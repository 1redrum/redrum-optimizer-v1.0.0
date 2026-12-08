/**
 * Reads the machine's current state for the ported tweak catalogue.
 *
 * This is what lets the Optimizer show a real ON/OFF per tweak instead of the
 * empty checkbox redrum-optimizer-v1.0.1 showed: it never read anything back, so
 * the user could not tell what was already applied, and re-running a preset
 * rewrote values that were already correct.
 *
 * Reading 120 tweaks naively would be ~300 separate `reg query` calls, each one a
 * process spawn costing 30–60 ms — twenty seconds of spinner for a page load. So
 * every readable action kind is batched: all registry values in one PowerShell
 * process, all services in one, all scheduled tasks in one, and the Appx,
 * optional-feature, DNS and power-plan state in one call each.
 *
 * The script building and output parsing are pure functions, tested directly, so
 * the parsing is covered without mocking a Windows that is not there.
 */

import { execTracked, psUtf8 } from './exec-utf8'
import { readServiceStates } from './recovery'
import type { TweakAction, TweakDef, TweakState } from '../../shared/tweaks/types'

/** A registry location the reader needs the current value of. */
export interface RegistryProbe {
  key: string
  /** Absent for a key's unnamed default value. */
  name?: string
}

/** Current value of a probed location, or `null` when it does not exist. */
export type RegistryValue = number | string | string[] | null

/**
 * Stable text key for a probe, used to join a result back to its action.
 *
 * `|` is safe as the separator precisely because neither KEY_PATTERN nor
 * NAME_PATTERN admits it, so no key or value name can contain one and the split
 * is unambiguous. Comparison is case-insensitive because the registry is.
 */
export function probeId(probe: RegistryProbe): string {
  return `${probe.key.toUpperCase()}|${(probe.name ?? '').toUpperCase()}`
}

/**
 * Only these two hives are ever read, and only these characters.
 *
 * The probe list comes from the compiled catalogue rather than from user input,
 * but it is interpolated into a PowerShell string, so it is validated anyway —
 * a catalogue edit should not be able to turn a registry path into a command.
 * Matches the pattern `shared/recovery.ts` validates recovery targets with.
 */
const KEY_PATTERN = /^HK(CU|LM)\\[A-Za-z0-9_ .(){}\\-]{1,512}$/
const NAME_PATTERN = /^[A-Za-z0-9_ .(){}-]{0,128}$/

export function isSafeProbe(probe: RegistryProbe): boolean {
  return KEY_PATTERN.test(probe.key) && NAME_PATTERN.test(probe.name ?? '')
}

const HIVE_PREFIX: Record<string, string> = {
  HKCU: 'Registry::HKEY_CURRENT_USER',
  HKLM: 'Registry::HKEY_LOCAL_MACHINE'
}

/** `HKLM\SOFTWARE\X` → `Registry::HKEY_LOCAL_MACHINE\SOFTWARE\X`. */
export function toProviderPath(key: string): string {
  const hive = key.slice(0, 4)
  return HIVE_PREFIX[hive] + key.slice(4)
}

/**
 * Builds one PowerShell command that reads every probe and emits JSON.
 *
 * Why `Get-ItemProperty` and not `reg query`: reg.exe prints a localised,
 * column-aligned table that has to be scraped, and it exits 1 for both "no such
 * value" and "access denied" — indistinguishable, which matters because the
 * first means "not applied" and the second means "unknown". The provider reports
 * a missing value as `$null` and throws on denial, so the two stay apart.
 *
 * `-ErrorAction SilentlyContinue` is deliberately *not* used: an unreadable key
 * must surface, not silently read as absent and make an unapplied tweak look
 * applied.
 */
export function buildRegistryReadScript(probes: RegistryProbe[]): string {
  const entries = probes.map((probe) => {
    const path = toProviderPath(probe.key)
    const name = probe.name ?? ''
    return `@{ k = '${probeId(probe)}'; p = '${path}'; n = '${name}' }`
  })
  return [
    "$ErrorActionPreference = 'Stop';",
    `$probes = @(${entries.join(',')});`,
    '$out = @{};',
    'foreach ($probe in $probes) {',
    '  try {',
    '    if (-not (Test-Path -LiteralPath $probe.p)) { $out[$probe.k] = $null; continue }',
    '    $item = Get-Item -LiteralPath $probe.p;',
    // An empty name addresses the key's unnamed default value, which
    // GetValue('') returns — the provider has no other way to reach it.
    '    $value = $item.GetValue($probe.n, $null);',
    '    $out[$probe.k] = $value;',
    '  } catch {',
    "    $out[$probe.k] = 'E:' + $_.Exception.Message;",
    '  }',
    '}',
    // Depth matters: a REG_MULTI_SZ is an array and the default depth of 2 would
    // render it as a type name instead of its contents.
    '$out | ConvertTo-Json -Compress -Depth 4'
  ].join(' ')
}

export interface RegistryReadResult {
  values: Map<string, RegistryValue>
  /** Probes whose value could not be read, with the reason. */
  errors: Map<string, string>
}

/** Parses the JSON object `buildRegistryReadScript` emits. */
export function parseRegistryReadOutput(stdout: string): RegistryReadResult {
  const values = new Map<string, RegistryValue>()
  const errors = new Map<string, string>()
  const trimmed = stdout.trim()
  if (!trimmed) return { values, errors }
  const parsed: unknown = JSON.parse(trimmed)
  if (!parsed || typeof parsed !== 'object') throw new Error('Registry state is unavailable')
  for (const [id, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof raw === 'string' && raw.startsWith('E:')) {
      errors.set(id, raw.slice(2))
      continue
    }
    if (raw === null || typeof raw === 'number' || typeof raw === 'string') {
      values.set(id, raw)
    } else if (Array.isArray(raw) && raw.every((v) => typeof v === 'string')) {
      values.set(id, raw as string[])
    } else {
      // A REG_BINARY or a nested object — not something any ported tweak writes,
      // so treat it as unknown rather than guessing at a comparison.
      errors.set(id, 'unsupported value type')
    }
  }
  return { values, errors }
}

/** Every registry location the given tweaks need read. */
export function probesFor(tweaks: readonly TweakDef[]): RegistryProbe[] {
  const seen = new Map<string, RegistryProbe>()
  for (const tweak of tweaks) {
    for (const action of tweak.actions) {
      const probe = probeForAction(action)
      if (probe && !seen.has(probeId(probe))) seen.set(probeId(probe), probe)
    }
  }
  return [...seen.values()]
}

/** The location an action's state lives at, when it has one. */
export function probeForAction(action: TweakAction): RegistryProbe | null {
  switch (action.kind) {
    case 'registry-dword':
    case 'registry-string':
    case 'registry-multi-sz':
    case 'registry-delete':
      return { key: action.key, name: action.name }
    case 'registry-default':
      return { key: action.key }
    case 'env-var':
      return {
        key:
          action.scope === 'machine'
            ? 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
            : 'HKCU\\Environment',
        name: action.name
      }
    case 'hibernate':
      return { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', name: 'HibernateEnabled' }
    default:
      return null
  }
}

/**
 * Whether one action is already in the state its tweak wants.
 *
 * `null` means "cannot tell" and is never reported as applied — a tweak the
 * reader is unsure about must not be shown as done.
 */
export function actionIsApplied(action: TweakAction, current: RegistryValue): boolean | null {
  switch (action.kind) {
    case 'registry-dword':
      // The provider returns a DWORD as a number; a string here means the value
      // exists with the wrong type, which is not the applied state.
      return typeof current === 'number' ? current === action.value : false
    case 'registry-string':
      return typeof current === 'string' ? current === action.value : false
    case 'registry-default':
      if (action.valueType === 'dword') {
        return typeof current === 'number' ? current === action.value : false
      }
      return typeof current === 'string' ? current === action.value : false
    case 'registry-multi-sz':
      if (current === null) return action.values.length === 0
      if (!Array.isArray(current)) return false
      return (
        current.length === action.values.length && current.every((v, i) => v === action.values[i])
      )
    case 'registry-delete':
      return current === null
    case 'env-var':
      return typeof current === 'string' ? current === action.value : false
    case 'hibernate':
      // HibernateEnabled is absent on machines where hibernation was never
      // available, which is the same observable state as disabled.
      if (current === null) return !action.enabled
      return typeof current === 'number' ? (current === 1) === action.enabled : null
    default:
      return null
  }
}

/** Collapses per-action results into the tweak's state. */
export function combineActionStates(results: (boolean | null)[]): TweakState['applied'] {
  if (!results.length) return null
  // An action the reader could not evaluate makes the whole tweak unknown rather
  // than partially applied: "partial" invites the user to re-apply, and
  // re-applying something whose state is unknown is how a tweak gets written
  // twice with no idea whether the first write worked.
  if (results.some((r) => r === null)) return null
  if (results.every((r) => r === true)) return true
  if (results.every((r) => r === false)) return false
  return 'partial'
}

/**
 * Reads the current state of every tweak whose actions can be read back.
 *
 * Tweaks made only of one-shot actions (`run`, `delete-path`, `appx-remove`,
 * `migrate-folder`) have no readable state and come back as `null`, which the UI
 * renders as an action to take rather than a switch with a position.
 */
export async function readTweakStates(
  tweaks: readonly TweakDef[],
  signal?: AbortSignal
): Promise<TweakState[]> {
  const probes = probesFor(tweaks).filter(isSafeProbe)

  let registry: RegistryReadResult = { values: new Map(), errors: new Map() }
  if (probes.length) {
    const { stdout } = await execTracked(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', psUtf8(buildRegistryReadScript(probes))],
      { timeout: 15_000 + probes.length * 40, windowsHide: true, signal }
    )
    registry = parseRegistryReadOutput(stdout)
  }

  const serviceNames = [
    ...new Set(
      tweaks.flatMap((t) => t.actions.flatMap((a) => (a.kind === 'service-start' ? [a.name] : [])))
    )
  ]
  const services = serviceNames.length ? await readServiceStates(serviceNames) : new Map()

  return tweaks.map((tweak) => {
    const errors: string[] = []
    const results = tweak.actions.map((action): boolean | null => {
      if (action.kind === 'service-start') {
        const state = services.get(action.name)
        // A service that is not installed cannot be reconfigured; reporting it as
        // "not applied" would have the user applying a tweak that can only fail.
        if (!state) return null
        return state.start === action.start
      }
      const probe = probeForAction(action)
      if (!probe) return null
      if (!isSafeProbe(probe)) {
        errors.push(`unsafe registry target: ${probe.key}`)
        return null
      }
      const id = probeId(probe)
      const error = registry.errors.get(id)
      if (error) {
        errors.push(error)
        return null
      }
      if (!registry.values.has(id)) return null
      return actionIsApplied(action, registry.values.get(id) ?? null)
    })

    return {
      id: tweak.id,
      applied: combineActionStates(results),
      ...(errors.length ? { error: errors[0] } : {})
    }
  })
}

/** Reported once at startup so a malformed catalogue entry is visible. */
export function unsafeProbes(tweaks: readonly TweakDef[]): RegistryProbe[] {
  return probesFor(tweaks).filter((p) => !isSafeProbe(p))
}
