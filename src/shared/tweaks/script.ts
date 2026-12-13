/**
 * Renders selected tweaks as the PowerShell that `autounattend.xml` runs at
 * first logon.
 *
 * This is the half of the unattended install that v1.0.1 never had to think
 * about, because there a tweak *was* a list of PowerShell lines — the answer
 * file just concatenated them. Here a tweak is declarative data interpreted by
 * `main/services/tweak-engine.ts`, so an answer file needs that interpretation
 * written out ahead of time, with no engine present to do it.
 *
 * Two things follow from the engine being absent, and they are the whole design:
 *
 *  1. **Nothing can be undone.** The engine records the previous value in
 *     `recovery-store` before every write; a script running during Setup has
 *     nowhere to record it and no app installed to read it back. So the
 *     generated script is one-way, and the page says so.
 *
 *  2. **Guards that live in the engine cannot be assumed.** `delete-path` goes
 *     through the deletion service so there is a log of what went, and
 *     `migrate-folder` refuses to delete the source until it has verified every
 *     file arrived and that none was a cloud-only placeholder. Re-implementing
 *     those in generated text, to run unattended with nobody watching, is how
 *     you lose someone's OneDrive files. Tweaks using them are left out and
 *     reported, so the user applies them from the Optimizer after install
 *     instead of believing they ran.
 *
 * Pure, so the exact script is unit-tested rather than inferred.
 */

import type { TweakAction, TweakDef } from './types'
import { isRunnable, isSafeAppxPattern, isSafeDnsServer, isSafeHostname } from './validation'
import { SERVICE_START_MODE } from './validation'

/** Why a selected tweak is not in the generated script. */
export type OmissionReason =
  /** Uses `delete-path` or `migrate-folder`, whose safety lives in the engine. */
  | 'needs-engine-guards'
  /** A value in the catalogue failed the same validation the engine applies. */
  | 'unsafe-value'

export interface OmittedTweak {
  id: string
  reason: OmissionReason
}

export interface TweakScript {
  /** The PowerShell body. Empty when nothing could be rendered. */
  script: string
  /** Tweaks deliberately left out, with the reason. Never silently dropped. */
  omitted: OmittedTweak[]
  /** How many tweaks the script actually covers. */
  included: number
}

/** Action kinds whose safety depends on the engine's own guards. */
const ENGINE_ONLY_KINDS = new Set<TweakAction['kind']>(['delete-path', 'migrate-folder'])

/**
 * Quotes a value for a PowerShell single-quoted string.
 *
 * A single-quoted string in PowerShell has exactly one escape — a doubled
 * quote — and interpolates nothing, so `$`, backticks and semicolons inside it
 * are literal. That makes it the only quoting worth using for values that come
 * from a catalogue and end up in a script that runs elevated.
 */
export function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Renders one action, or null when this action cannot be written out safely. */
function renderAction(action: TweakAction): string[] | null {
  switch (action.kind) {
    case 'registry-dword':
    case 'registry-string': {
      const type = action.kind === 'registry-dword' ? 'REG_DWORD' : 'REG_SZ'
      return [
        `reg.exe add ${psQuote(action.key)} /v ${psQuote(action.name)} /t ${type} /d ${psQuote(String(action.value))} /f | Out-Null`
      ]
    }
    case 'registry-delete':
      // Absent is the state the tweak wants, so a failure here is not one.
      return [
        `reg.exe delete ${psQuote(action.key)} /v ${psQuote(action.name)} /f 2>$null | Out-Null`
      ]
    case 'registry-default': {
      const type = action.valueType === 'dword' ? 'REG_DWORD' : 'REG_SZ'
      return [
        `reg.exe add ${psQuote(action.key)} /ve /t ${type} /d ${psQuote(String(action.value))} /f | Out-Null`
      ]
    }
    case 'registry-multi-sz': {
      const base = `reg.exe add ${psQuote(action.key)} /v ${psQuote(action.name)} /t REG_MULTI_SZ`
      return action.values.length
        ? [`${base} /d ${psQuote(action.values.join('\\0'))} /f | Out-Null`]
        : [`${base} /f | Out-Null`]
    }
    case 'appx-deprovision': {
      if (!isSafeAppxPattern(action.package)) return null
      return [
        `Get-AppxProvisionedPackage -Online | Where-Object { $_.DisplayName -like ${psQuote(action.package)} } | ` +
          'ForEach-Object { Remove-AppxProvisionedPackage -Online -PackageName $_.PackageName -ErrorAction SilentlyContinue } | Out-Null'
      ]
    }
    case 'appx-remove': {
      if (!isSafeAppxPattern(action.pattern)) return null
      return [
        `Get-AppxPackage -AllUsers -Name ${psQuote(action.pattern)} -ErrorAction SilentlyContinue | ` +
          'ForEach-Object { Remove-AppxPackage -Package $_.PackageFullName -AllUsers -ErrorAction SilentlyContinue } | Out-Null'
      ]
    }
    case 'service-start': {
      const lines: string[] = []
      if (!action.running) {
        lines.push(
          `Stop-Service -Name ${psQuote(action.name)} -Force -ErrorAction SilentlyContinue`
        )
      }
      lines.push(
        `sc.exe config ${psQuote(action.name)} start= ${SERVICE_START_MODE[action.start]} | Out-Null`
      )
      return lines
    }
    case 'task-enabled':
      return [
        `schtasks.exe /change /tn ${psQuote(action.name)} ${action.enabled ? '/enable' : '/disable'} 2>$null | Out-Null`
      ]
    case 'tasks-under':
      // The engine enumerates the folder so each task gets its own undo entry.
      // There is no undo here, so the whole folder can go in one pipeline.
      return [
        `Get-ScheduledTask -TaskPath ${psQuote(action.path)} -ErrorAction SilentlyContinue | ` +
          `${action.enabled ? 'Enable-ScheduledTask' : 'Disable-ScheduledTask'} -ErrorAction SilentlyContinue | Out-Null`
      ]
    case 'env-var': {
      const key =
        action.scope === 'machine'
          ? 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
          : 'HKCU\\Environment'
      return renderAction({
        kind: 'registry-string',
        key,
        name: action.name,
        value: action.value
      })
    }
    case 'power-scheme':
      return [`powercfg.exe /setactive ${psQuote(action.guid)} | Out-Null`]
    case 'hibernate':
      return [`powercfg.exe /hibernate ${action.enabled ? 'on' : 'off'} | Out-Null`]
    case 'windows-feature': {
      const verb = action.enabled
        ? 'Enable-WindowsOptionalFeature'
        : 'Disable-WindowsOptionalFeature'
      return [
        `${verb} -Online -NoRestart -FeatureName ${psQuote(action.name)} -ErrorAction SilentlyContinue | Out-Null`
      ]
    }
    case 'dns-servers': {
      for (const a of action.ipv4) if (!isSafeDnsServer(a, 'ipv4')) return null
      for (const a of action.ipv6) if (!isSafeDnsServer(a, 'ipv6')) return null
      const all = [...action.ipv4, ...action.ipv6]
      const set = all.length
        ? `Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses @(${all.map(psQuote).join(',')}) -ErrorAction SilentlyContinue`
        : 'Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue'
      // Physical adapters only: a VPN or Hyper-V switch has its own resolvers
      // for a reason, and overwriting them breaks internal name resolution.
      return [
        `Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { ${set} }`
      ]
    }
    case 'hosts-block': {
      for (const d of action.domains) if (!isSafeHostname(d)) return null
      if (!action.domains.length) return []
      const entries = action.domains.map((d) => `0.0.0.0 ${d}`)
      // The same delimited block the app owns at runtime, so the Optimizer can
      // still revert it later on the installed machine.
      return [
        '$hosts = Join-Path $env:SystemRoot "System32\\drivers\\etc\\hosts"',
        `$block = @(${['# BEGIN REDRUM Optimizer', ...entries, '# END REDRUM Optimizer'].map(psQuote).join(',')})`,
        'Add-Content -Path $hosts -Value $block -Encoding ASCII -ErrorAction SilentlyContinue'
      ]
    }
    case 'run': {
      if (!isRunnable(action.command)) return null
      const args = action.args.map(psQuote).join(' ')
      return [`& ${psQuote(action.command)}${args ? ' ' + args : ''} | Out-Null`]
    }
    case 'delete-path':
    case 'migrate-folder':
      // Handled before this function is reached; see ENGINE_ONLY_KINDS.
      return null
  }
}

const HEADER = [
  '# Generated by REDRUM Optimizer for autounattend.xml.',
  '# Runs once, elevated, at first logon. One-way: the Optimizer records an undo',
  '# for every change it makes itself, but nothing here can be reverted, because',
  '# there is no installed app to record the previous values into.',
  '$ErrorActionPreference = "Continue"',
  ''
]

/**
 * Builds the first-logon script for the given tweaks.
 *
 * Each tweak is wrapped in its own `try`, so one failing registry key does not
 * take the remaining fifty with it — the same isolation the engine gives at
 * runtime, and the reason the original's single concatenated `.ps1` was
 * all-or-nothing.
 */
export function buildTweakScript(tweaks: TweakDef[]): TweakScript {
  const omitted: OmittedTweak[] = []
  const blocks: string[] = []

  for (const tweak of tweaks) {
    if (tweak.actions.some((a) => ENGINE_ONLY_KINDS.has(a.kind))) {
      omitted.push({ id: tweak.id, reason: 'needs-engine-guards' })
      continue
    }
    const lines: string[] = []
    let unsafe = false
    for (const action of tweak.actions) {
      const rendered = renderAction(action)
      if (rendered === null) {
        unsafe = true
        break
      }
      lines.push(...rendered)
    }
    if (unsafe) {
      omitted.push({ id: tweak.id, reason: 'unsafe-value' })
      continue
    }
    if (!lines.length) continue
    blocks.push(
      [`# ${tweak.id}`, 'try {', ...lines.map((l) => `  ${l}`), '} catch { }', ''].join('\n')
    )
  }

  return {
    script: blocks.length ? [...HEADER, ...blocks].join('\n') : '',
    omitted,
    included: blocks.length
  }
}
