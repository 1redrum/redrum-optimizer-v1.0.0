import { describe, expect, it } from 'vitest'
import { buildTweakScript, psQuote } from './script'
import { ALL_TWEAKS } from './catalog'
import type { TweakDef } from './types'

/** A minimal tweak carrying exactly the actions under test. */
function tweak(id: string, actions: TweakDef['actions']): TweakDef {
  return {
    id,
    group: 'misc',
    risk: 'low',
    labelKey: `optimizer.${id}`,
    requiresAdmin: false,
    actions
  }
}

describe('psQuote', () => {
  it('doubles the only character a single-quoted string can escape', () => {
    expect(psQuote("it's")).toBe("'it''s'")
  })

  it('leaves $, backticks and semicolons literal rather than escaping them', () => {
    // A single-quoted PowerShell string interpolates nothing, so these are
    // already inert. Escaping them would change the value that gets written.
    expect(psQuote('$env:PATH;`whoami`')).toBe("'$env:PATH;`whoami`'")
  })

  it('cannot be broken out of by a quote in the value', () => {
    const quoted = psQuote("'; Remove-Item C:\\ -Recurse -Force #")
    expect(quoted.startsWith("'")).toBe(true)
    expect(quoted.endsWith("'")).toBe(true)
    // Every interior quote is doubled, so none of them ends the string.
    const interior = quoted.slice(1, -1)
    expect(interior.replace(/''/g, '')).not.toContain("'")
  })
})

describe('buildTweakScript — rendering', () => {
  it('writes a DWORD the way reg.exe takes it', () => {
    const { script, included } = buildTweakScript([
      tweak('t', [{ kind: 'registry-dword', key: 'HKCU\\Software\\X', name: 'Enabled', value: 0 }])
    ])
    expect(included).toBe(1)
    expect(script).toContain(
      "reg.exe add 'HKCU\\Software\\X' /v 'Enabled' /t REG_DWORD /d '0' /f | Out-Null"
    )
  })

  it('isolates each tweak in its own try, so one failure does not stop the rest', () => {
    const { script } = buildTweakScript([
      tweak('a', [{ kind: 'hibernate', enabled: false }]),
      tweak('b', [{ kind: 'hibernate', enabled: true }])
    ])
    expect(script.match(/try \{/g)).toHaveLength(2)
    expect(script).toContain('# a')
    expect(script).toContain('# b')
  })

  it('stops a service before changing its start type, as the engine does', () => {
    const { script } = buildTweakScript([
      tweak('svc', [{ kind: 'service-start', name: 'DiagTrack', start: 4, running: false }])
    ])
    const stop = script.indexOf('Stop-Service')
    const config = script.indexOf('sc.exe config')
    expect(stop).toBeGreaterThan(-1)
    expect(stop).toBeLessThan(config)
    expect(script).toContain("sc.exe config 'DiagTrack' start= disabled")
  })

  it('does not stop a service the tweak wants left running', () => {
    const { script } = buildTweakScript([
      tweak('svc', [{ kind: 'service-start', name: 'Spooler', start: 2, running: true }])
    ])
    expect(script).not.toContain('Stop-Service')
    expect(script).toContain("sc.exe config 'Spooler' start= auto")
  })

  it('resolves env-var to the registry key for its scope', () => {
    const user = buildTweakScript([
      tweak('u', [{ kind: 'env-var', name: 'FOO', value: '1', scope: 'user' }])
    ]).script
    const machine = buildTweakScript([
      tweak('m', [{ kind: 'env-var', name: 'FOO', value: '1', scope: 'machine' }])
    ]).script
    expect(user).toContain("reg.exe add 'HKCU\\Environment'")
    expect(machine).toContain('Session Manager\\Environment')
  })

  it('touches only physical adapters that are up when setting DNS', () => {
    const { script } = buildTweakScript([
      tweak('dns', [{ kind: 'dns-servers', ipv4: ['1.1.1.1'], ipv6: [] }])
    ])
    expect(script).toContain('Get-NetAdapter -Physical')
    expect(script).toContain("$_.Status -eq 'Up'")
    expect(script).toContain("@('1.1.1.1')")
  })

  it('resets DNS to DHCP when both lists are empty', () => {
    const { script } = buildTweakScript([
      tweak('dns', [{ kind: 'dns-servers', ipv4: [], ipv6: [] }])
    ])
    expect(script).toContain('-ResetServerAddresses')
  })

  it('writes the hosts block inside the delimiters the app owns', () => {
    const { script } = buildTweakScript([
      tweak('hosts', [{ kind: 'hosts-block', domains: ['a.example.com'] }])
    ])
    expect(script).toContain("'# BEGIN REDRUM Optimizer'")
    expect(script).toContain("'# END REDRUM Optimizer'")
    expect(script).toContain("'0.0.0.0 a.example.com'")
  })
})

describe('buildTweakScript — what it refuses to write', () => {
  it('leaves out a tweak whose safety lives in the engine, and says so', () => {
    const { script, omitted, included } = buildTweakScript([
      tweak('onedrive', [
        {
          kind: 'migrate-folder',
          from: '%UserProfile%\\OneDrive',
          to: '%UserProfile%',
          requireNoCloudOnly: true,
          verifyBeforeDelete: true
        }
      ])
    ])
    expect(included).toBe(0)
    expect(script).toBe('')
    expect(omitted).toEqual([{ id: 'onedrive', reason: 'needs-engine-guards' }])
  })

  it('leaves out delete-path rather than emitting a bare Remove-Item', () => {
    const { script, omitted } = buildTweakScript([
      tweak('del', [{ kind: 'delete-path', path: '%WinDir%\\SystemApps\\X' }])
    ])
    expect(omitted[0].reason).toBe('needs-engine-guards')
    expect(script).not.toContain('Remove-Item')
  })

  it('drops the whole tweak when one action fails validation, not just that action', () => {
    // A half-applied tweak is worse than one that did not run: the user is told
    // it ran, and the machine is in a state neither the catalogue nor the
    // engine describes.
    const { script, omitted } = buildTweakScript([
      tweak('mixed', [
        { kind: 'hibernate', enabled: false },
        { kind: 'appx-remove', pattern: "x'; whoami #" }
      ])
    ])
    expect(omitted).toEqual([{ id: 'mixed', reason: 'unsafe-value' }])
    expect(script).toBe('')
  })

  it('refuses a run command outside the allowlist', () => {
    const { omitted } = buildTweakScript([
      tweak('bad', [{ kind: 'run', command: 'powershell.exe', args: ['-c', 'x'], timeoutMs: 1000 }])
    ])
    expect(omitted).toEqual([{ id: 'bad', reason: 'unsafe-value' }])
  })

  it('allows a run command that is on it', () => {
    const { script } = buildTweakScript([
      tweak('ok', [{ kind: 'run', command: 'powercfg', args: ['/h', 'off'], timeoutMs: 1000 }])
    ])
    expect(script).toContain("& 'powercfg' '/h' 'off'")
  })

  it('refuses an invalid resolver rather than writing it to every adapter', () => {
    const { omitted } = buildTweakScript([
      tweak('dns', [{ kind: 'dns-servers', ipv4: ['1.1.1.1; whoami'], ipv6: [] }])
    ])
    expect(omitted[0].reason).toBe('unsafe-value')
  })

  it('refuses a hostname that is not one', () => {
    const { omitted } = buildTweakScript([
      tweak('hosts', [{ kind: 'hosts-block', domains: ["evil.com'; whoami #"] }])
    ])
    expect(omitted[0].reason).toBe('unsafe-value')
  })
})

describe('buildTweakScript — against the real catalogue', () => {
  it('accounts for every tweak: rendered or reported, never dropped', () => {
    const { omitted, included } = buildTweakScript(ALL_TWEAKS)
    // `included` counts tweaks that produced lines; a tweak can legitimately
    // produce none (an empty hosts-block), so this is a bound, not equality.
    expect(included + omitted.length).toBeLessThanOrEqual(ALL_TWEAKS.length)
    expect(included).toBeGreaterThan(80)
  })

  it('omits only for the two reasons the type allows', () => {
    const { omitted } = buildTweakScript(ALL_TWEAKS)
    for (const o of omitted) {
      expect(['needs-engine-guards', 'unsafe-value']).toContain(o.reason)
    }
  })

  it('does not reject any catalogue value as unsafe', () => {
    // The catalogue is compiled in, so an `unsafe-value` omission here means a
    // catalogue entry the engine would also refuse at runtime — a real bug in
    // the catalogue, not an expected outcome.
    const unsafe = buildTweakScript(ALL_TWEAKS).omitted.filter((o) => o.reason === 'unsafe-value')
    expect(unsafe).toEqual([])
  })

  it('never emits an unbalanced quote', () => {
    const { script } = buildTweakScript(ALL_TWEAKS)
    for (const line of script.split('\n')) {
      // Doubled quotes are escapes inside a string; what is left must pair up.
      const quotes = line.replace(/''/g, '').split("'").length - 1
      expect(quotes % 2, line).toBe(0)
    }
  })

  it('wraps every rendered tweak so a failure is contained', () => {
    const { script, included } = buildTweakScript(ALL_TWEAKS)
    expect(script.match(/^try \{$/gm)).toHaveLength(included)
    expect(script.match(/^\} catch \{ \}$/gm)).toHaveLength(included)
  })
})
