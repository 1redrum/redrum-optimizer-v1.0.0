import { describe, expect, it } from 'vitest'
import {
  actionIsApplied,
  buildRegistryReadScript,
  combineActionStates,
  isSafeProbe,
  parseRegistryReadOutput,
  probeForAction,
  probeId,
  probesFor,
  toProviderPath,
  unsafeProbes,
  type RegistryProbe
} from './tweak-registry'
import { ALL_TWEAKS } from '../../shared/tweaks/catalog'
import type { TweakAction, TweakDef } from '../../shared/tweaks/types'

const tweak = (id: string, actions: TweakAction[]): TweakDef => ({
  id,
  group: 'misc',
  risk: 'low',
  labelKey: `tweaks.${id}.label`,
  requiresAdmin: false,
  actions
})

describe('probe identity', () => {
  it('is case-insensitive, because the registry is', () => {
    expect(probeId({ key: 'HKCU\\Software\\X', name: 'Value' })).toBe(
      probeId({ key: 'hkcu\\software\\x', name: 'value' })
    )
  })

  it('tells a key apart from the same key with a value name', () => {
    expect(probeId({ key: 'HKCU\\Software\\X' })).not.toBe(
      probeId({ key: 'HKCU\\Software\\X', name: 'X' })
    )
  })

  /**
   * The separator has to be a character no validated key or name can contain,
   * or two different probes could collapse into one and a tweak would read
   * another tweak's value. Keys legitimately contain spaces and backslashes, so
   * neither would do.
   */
  it('separates on a character the patterns exclude', () => {
    const withSpaces: RegistryProbe = { key: 'HKCU\\Control Panel\\Desktop', name: 'Menu Show' }
    expect(isSafeProbe(withSpaces)).toBe(true)
    expect(probeId(withSpaces).split('|')).toHaveLength(2)
  })
})

describe('probe validation', () => {
  it('accepts the hives and characters the catalogue actually uses', () => {
    expect(isSafeProbe({ key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows' })).toBe(true)
    expect(isSafeProbe({ key: 'HKCU\\Control Panel\\Desktop', name: 'MenuShowDelay' })).toBe(true)
    // GUIDs in braces, which several ported tweaks need.
    expect(
      isSafeProbe({
        key: 'HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}'
      })
    ).toBe(true)
  })

  it('refuses anything that could break out of the PowerShell string', () => {
    for (const key of [
      "HKCU\\Software\\X'; Remove-Item C:\\ -Recurse; '",
      'HKCU\\Software\\$(whoami)',
      'HKCR\\Software\\X',
      'HKLM\\Software\\X`n'
    ]) {
      expect(isSafeProbe({ key }), key).toBe(false)
    }
  })

  it('refuses a value name carrying a quote or a dollar', () => {
    const key = 'HKCU\\Software\\X'
    expect(isSafeProbe({ key, name: "a'b" })).toBe(false)
    expect(isSafeProbe({ key, name: '$env:PATH' })).toBe(false)
  })

  /** The catalogue is compiled in, so this is a build-time guarantee. */
  it('finds no unsafe probe anywhere in the shipped catalogue', () => {
    expect(unsafeProbes(ALL_TWEAKS)).toEqual([])
  })
})

describe('provider paths', () => {
  it('maps both hives to their provider form', () => {
    expect(toProviderPath('HKLM\\SOFTWARE\\X')).toBe('Registry::HKEY_LOCAL_MACHINE\\SOFTWARE\\X')
    expect(toProviderPath('HKCU\\Software\\X')).toBe('Registry::HKEY_CURRENT_USER\\Software\\X')
  })
})

describe('the batched read script', () => {
  it('reads every probe in a single process', () => {
    const script = buildRegistryReadScript([
      { key: 'HKCU\\Software\\A', name: 'One' },
      { key: 'HKLM\\SOFTWARE\\B', name: 'Two' }
    ])
    expect(script.match(/Get-Item /g) ?? []).toHaveLength(1)
    expect(script).toContain('Registry::HKEY_CURRENT_USER\\Software\\A')
    expect(script).toContain('Registry::HKEY_LOCAL_MACHINE\\SOFTWARE\\B')
  })

  /**
   * `Get-Item` on a key that does not exist throws under `Stop`, which would
   * abort the whole batch and lose the other 290 reads. The existence check is
   * what keeps one absent key from costing every other result.
   */
  it('checks a key exists before reading it, so one absent key cannot fail the batch', () => {
    const script = buildRegistryReadScript([{ key: 'HKCU\\Software\\A', name: 'One' }])
    expect(script.indexOf('Test-Path')).toBeLessThan(script.indexOf('Get-Item'))
  })

  it('serialises deeply enough to render a REG_MULTI_SZ as its contents', () => {
    expect(buildRegistryReadScript([{ key: 'HKCU\\Software\\A', name: 'One' }])).toContain(
      '-Depth 4'
    )
  })

  it('asks for the unnamed default value with an empty name', () => {
    expect(buildRegistryReadScript([{ key: 'HKCU\\Software\\A' }])).toContain("n = ''")
  })
})

describe('parsing the read output', () => {
  it('returns an empty result for empty output rather than throwing', () => {
    expect(parseRegistryReadOutput('   ').values.size).toBe(0)
  })

  it('reads numbers, strings, arrays and absent values', () => {
    const { values } = parseRegistryReadOutput(
      JSON.stringify({
        'HKCU\\A|ONE': 1,
        'HKCU\\A|TWO': 'Deny',
        'HKCU\\A|THREE': ['x', 'y'],
        'HKCU\\A|FOUR': null
      })
    )
    expect(values.get('HKCU\\A|ONE')).toBe(1)
    expect(values.get('HKCU\\A|TWO')).toBe('Deny')
    expect(values.get('HKCU\\A|THREE')).toEqual(['x', 'y'])
    expect(values.get('HKCU\\A|FOUR')).toBeNull()
  })

  /**
   * An unreadable key has to stay distinguishable from an absent one. Absent
   * means "not applied"; unreadable means "unknown", and reporting the second as
   * the first would show a tweak as pending on a machine where it cannot be read.
   */
  it('keeps an access failure separate from an absent value', () => {
    const { values, errors } = parseRegistryReadOutput(
      JSON.stringify({ 'HKLM\\A|ONE': 'E:Requested registry access is not allowed.' })
    )
    expect(values.has('HKLM\\A|ONE')).toBe(false)
    expect(errors.get('HKLM\\A|ONE')).toContain('not allowed')
  })

  it('treats a value type it cannot compare as unknown, not as a mismatch', () => {
    const { values, errors } = parseRegistryReadOutput(
      JSON.stringify({ 'HKLM\\A|ONE': { Length: 4 } })
    )
    expect(values.has('HKLM\\A|ONE')).toBe(false)
    expect(errors.get('HKLM\\A|ONE')).toBe('unsupported value type')
  })
})

describe('deciding whether an action is applied', () => {
  it('compares a DWORD by value', () => {
    const a: TweakAction = { kind: 'registry-dword', key: 'HKCU\\A', name: 'V', value: 1 }
    expect(actionIsApplied(a, 1)).toBe(true)
    expect(actionIsApplied(a, 0)).toBe(false)
    expect(actionIsApplied(a, null)).toBe(false)
  })

  /**
   * A value of the wrong type is not the applied state. This is the failure the
   * port's generator was built to prevent — a policy written as REG_SZ "1" where
   * Windows reads a DWORD does nothing at all — so the reader must not report it
   * as done either.
   */
  it('does not accept a string where a DWORD is wanted', () => {
    const a: TweakAction = { kind: 'registry-dword', key: 'HKCU\\A', name: 'V', value: 1 }
    expect(actionIsApplied(a, '1')).toBe(false)
  })

  it('compares a string by value', () => {
    const a: TweakAction = { kind: 'registry-string', key: 'HKCU\\A', name: 'V', value: 'Deny' }
    expect(actionIsApplied(a, 'Deny')).toBe(true)
    expect(actionIsApplied(a, 'Allow')).toBe(false)
  })

  it('treats an absent value as applied for a delete', () => {
    const a: TweakAction = { kind: 'registry-delete', key: 'HKCU\\A', name: 'V' }
    expect(actionIsApplied(a, null)).toBe(true)
    expect(actionIsApplied(a, 0)).toBe(false)
  })

  it('treats an absent MULTI_SZ as applied when the wanted list is empty', () => {
    const a: TweakAction = { kind: 'registry-multi-sz', key: 'HKCU\\A', name: 'V', values: [] }
    expect(actionIsApplied(a, null)).toBe(true)
    expect(actionIsApplied(a, [])).toBe(true)
    expect(actionIsApplied(a, ['x'])).toBe(false)
  })

  /**
   * Hibernation is absent rather than zero on machines that never had it, and
   * that is the same observable state as off — so `disablehibernation` must read
   * as already applied there instead of inviting a pointless `powercfg /h off`.
   */
  it('reads an absent HibernateEnabled as hibernation already off', () => {
    const off: TweakAction = { kind: 'hibernate', enabled: false }
    expect(actionIsApplied(off, null)).toBe(true)
    expect(actionIsApplied(off, 0)).toBe(true)
    expect(actionIsApplied(off, 1)).toBe(false)
  })

  it('cannot judge a one-shot action', () => {
    expect(actionIsApplied({ kind: 'appx-remove', pattern: '*X*' }, null)).toBeNull()
    expect(
      actionIsApplied({ kind: 'run', command: 'net', args: [], timeoutMs: 1 }, null)
    ).toBeNull()
  })
})

describe('combining a tweak-s action states', () => {
  it('is applied only when every action is', () => {
    expect(combineActionStates([true, true])).toBe(true)
    expect(combineActionStates([false, false])).toBe(false)
    expect(combineActionStates([true, false])).toBe('partial')
  })

  /**
   * One unreadable action makes the tweak unknown rather than partial. "Partial"
   * reads as an invitation to re-apply, and re-applying a tweak whose state could
   * not be read is how a value gets written twice with no idea whether the first
   * write landed.
   */
  it('is unknown, not partial, when any action could not be read', () => {
    expect(combineActionStates([true, null])).toBeNull()
    expect(combineActionStates([false, null])).toBeNull()
    expect(combineActionStates([])).toBeNull()
  })
})

describe('probe collection over the real catalogue', () => {
  it('deduplicates locations several tweaks share', () => {
    const shared: TweakAction = { kind: 'registry-dword', key: 'HKCU\\A', name: 'V', value: 1 }
    expect(probesFor([tweak('a', [shared]), tweak('b', [shared])])).toHaveLength(1)
  })

  it('derives the env-var probe from its scope', () => {
    const machine = probeForAction({
      kind: 'env-var',
      name: 'X',
      value: '1',
      scope: 'machine'
    })
    const user = probeForAction({ kind: 'env-var', name: 'X', value: '1', scope: 'user' })
    expect(machine?.key).toContain('HKLM')
    expect(user?.key).toBe('HKCU\\Environment')
  })

  it('collects a workable number of probes for the whole catalogue', () => {
    const probes = probesFor(ALL_TWEAKS)
    // One batched process either way; the point is that it is bounded and that
    // the catalogue has not silently stopped producing probes.
    expect(probes.length).toBeGreaterThan(200)
    expect(probes.length).toBeLessThan(600)
  })
})
