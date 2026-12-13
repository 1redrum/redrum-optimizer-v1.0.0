/**
 * Declarative tweak model — the catalogue ported from redrum-optimizer-v1.0.1.
 *
 * v1.0.1 shipped each tweak as a list of raw PowerShell lines that were
 * concatenated into one `.ps1` and launched in a detached window: all-or-nothing,
 * no current state, no progress, no undo. Here a tweak is *data* instead — a list
 * of declarative actions — and a single engine (`main/services/tweak-engine.ts`)
 * interprets them. That buys three things the original could not offer:
 *
 *  - `read`: every action knows how to report the machine's current value, so the
 *    UI shows a real ON/OFF instead of an empty checkbox.
 *  - `revert`: the previous value is captured before writing and recorded in
 *    `recovery-store`, so any tweak can be undone from the Recovery page.
 *  - isolation: one failing action reports itself and the rest still run.
 *
 * Keeping the actions declarative (rather than closures) also means the whole
 * catalogue is unit-testable without touching the registry.
 */

/** Tabs of the original v1.0.1 UI, kept so the port stays traceable to its source. */
export type TweakGroup =
  'tools' | 'debloat' | 'privacy' | 'telemetry' | 'gaming' | 'performance' | 'misc'

/**
 * How much damage a tweak can do if the user does not want it.
 *
 *  - `low`      cosmetic or trivially reversible (dark mode, show file extensions)
 *  - `medium`   changes behaviour but reverts cleanly (telemetry, power plan)
 *  - `high`     weakens security or removes a Windows component (HVCI, Defender CPU cap)
 *  - `irreversible` cannot be undone by `revert` (uninstalling an Appx package)
 */
export type TweakRisk = 'low' | 'medium' | 'high' | 'irreversible'

/** A single declarative change. The engine knows how to read, write and undo each. */
export type TweakAction =
  /** `reg add … /t REG_DWORD` — `value` is the state the tweak wants. */
  | { kind: 'registry-dword'; key: string; name: string; value: number }
  /** `reg add … /t REG_SZ`. Used by the CapabilityAccessManager "Deny" consents. */
  | { kind: 'registry-string'; key: string; name: string; value: string }
  /** `reg delete … /v`. Reverting re-creates the value the machine had. */
  | { kind: 'registry-delete'; key: string; name: string }
  /**
   * `reg add … /ve` — a key's unnamed default value. Distinct from a named value
   * because reg.exe addresses it with a different flag; writing an empty default
   * is how the classic context menu and the NVIDIA telemetry switch are set.
   */
  | {
      kind: 'registry-default'
      key: string
      valueType: 'string' | 'dword'
      value: string | number
    }
  /**
   * `reg add … /t REG_MULTI_SZ`. v1.0.1 only ever writes these empty, to clear an
   * AppPrivacy per-app override list so the global policy is what applies.
   */
  | { kind: 'registry-multi-sz'; key: string; name: string; values: string[] }
  /**
   * Marks an Appx package deprovisioned so Windows stops reinstalling it for new
   * users. v1.0.1 does this with a bare `reg add …\Deprovisioned\<pkg> /f`; naming
   * the intent keeps the catalogue readable and lets the engine verify it.
   */
  | { kind: 'appx-deprovision'; package: string }
  /** `sc config` + start/stop. `start` uses the Win32 service start types (2=auto, 3=manual, 4=disabled). */
  | { kind: 'service-start'; name: string; start: 0 | 1 | 2 | 3 | 4; running: boolean }
  /** `schtasks /change /disable` (or `/enable`). */
  | { kind: 'task-enabled'; name: string; enabled: boolean }
  /**
   * Every task under a folder. The engine enumerates the path at apply time and
   * records one recovery entry per task it actually touched, so the strict
   * single-task validation still applies and the undo is exact.
   *
   * v1.0.1 used `Unregister-ScheduledTask` for these, which deletes the task
   * definition outright and cannot be undone. Disabling achieves the same result
   * and stays reversible.
   */
  | { kind: 'tasks-under'; path: string; enabled: boolean }
  /** `powercfg /setactive`. Reverting restores the scheme that was active before. */
  | { kind: 'power-scheme'; guid: string }
  /** `powercfg /hibernate`. */
  | { kind: 'hibernate'; enabled: boolean }
  /**
   * `Get-AppxPackage … | Remove-AppxPackage`. Irreversible: the engine records no
   * recovery entry because reinstalling needs the original package, which is gone.
   */
  | { kind: 'appx-remove'; pattern: string }
  /** `Disable-WindowsOptionalFeature` / `Enable-WindowsOptionalFeature`. */
  | { kind: 'windows-feature'; name: string; enabled: boolean }
  /**
   * Recursive delete of a path, possibly containing a wildcard. Irreversible, so
   * any tweak using it is rated as such and the engine routes it through the
   * app's existing deletion service rather than a raw `Remove-Item -Force`:
   * these paths sit under WindowsApps and SystemApps, which are owned by
   * TrustedInstaller, and the deletion log is the only record of what went.
   */
  | { kind: 'delete-path'; path: string }
  /** `Set-DnsClientServerAddress` on every physical adapter. Empty = back to DHCP. */
  | { kind: 'dns-servers'; ipv4: string[]; ipv6: string[] }
  /**
   * Appends `0.0.0.0 <domain>` entries to the Windows hosts file, inside a
   * delimited block this app owns so reverting removes exactly what it added.
   *
   * The domain list is always a literal in the catalogue. v1.0.1 fetched its
   * Adobe blocklist from a third-party URL at apply time and piped the response
   * straight into the hosts file, which hands whoever controls that domain
   * control over name resolution on every machine that runs the tweak.
   */
  | { kind: 'hosts-block'; domains: string[] }
  /**
   * A persistent environment variable, as `setx` writes it. Scope `user` is
   * HKCU\\Environment, `machine` is the system environment and needs elevation.
   */
  | { kind: 'env-var'; name: string; value: string; scope: 'user' | 'machine' }
  /**
   * Moves a folder's contents elsewhere and then removes the empty folder.
   *
   * Only used to pull files out of the OneDrive folder before OneDrive goes.
   * v1.0.1 did this with `robocopy /mov` followed by an unconditional
   * `Remove-Item -Recurse -Force`, with no check that the move had worked and no
   * check for cloud-only placeholders — on an account with "Files On-Demand"
   * that deletes files whose only copy is in the cloud the user is about to lose
   * access to. Both guards are part of the action, not optional extras:
   *
   *  - `requireNoCloudOnly` aborts before moving anything if any file under
   *    `from` is a placeholder rather than a local file.
   *  - `verifyBeforeDelete` re-walks both sides and refuses to remove `from`
   *    unless every file arrived at `to`.
   */
  | {
      kind: 'migrate-folder'
      from: string
      to: string
      requireNoCloudOnly: boolean
      verifyBeforeDelete: boolean
    }
  /**
   * Escape hatch for the handful of v1.0.1 entries that are genuinely procedural
   * (SFC, DISM, cleanmgr, netsh reset). One-shot operations with nothing to read
   * and nothing to undo, so they are modelled as a run, not a state.
   */
  | { kind: 'run'; command: string; args: string[]; timeoutMs: number }

/** Action kinds that describe a *state* the engine can read back and restore. */
export type StatefulActionKind = Extract<
  TweakAction,
  { kind: 'registry-dword' | 'registry-string' | 'service-start' | 'task-enabled' }
>['kind']

/** Action kinds that only ever run forwards. */
export const ONE_SHOT_ACTION_KINDS = ['run', 'appx-remove'] as const

export interface TweakDef {
  /** Stable id. Deliberately the same string v1.0.1 used, so presets and exported configs stay compatible. */
  id: string
  group: TweakGroup
  risk: TweakRisk
  /** i18n key under the `optimizer` namespace; the label itself is never hardcoded here. */
  labelKey: string
  /** Longer i18n key explaining what the tweak changes. Optional for self-evident ones. */
  descriptionKey?: string
  /** True when any action needs an elevated token. The engine groups these so UAC is asked once. */
  requiresAdmin: boolean
  /** True when Windows only picks the change up after a restart; surfaced in the UI. */
  requiresReboot?: boolean
  /**
   * Excluded from the basic/strict/extreme presets even if v1.0.1 included it,
   * because the blast radius is bigger than a preset should decide silently
   * (e.g. removing the HEIF/HEVC media extensions breaks photo thumbnails).
   */
  excludeFromPresets?: boolean
  /** Only offered on these Windows builds, when the tweak targets one. */
  minWindowsBuild?: number
  /**
   * Tweaks sharing a group are mutually exclusive — v1.0.1 rendered these as
   * radios, not switches (one power plan, one DNS provider, one update policy).
   * Selecting one deselects its siblings instead of queueing both.
   */
  exclusiveGroup?: 'power-plan' | 'dns' | 'update-policy'
  actions: TweakAction[]
}

/** What the renderer gets: the definition minus the parts it cannot use. */
export interface Tweak {
  id: string
  group: TweakGroup
  risk: TweakRisk
  labelKey: string
  descriptionKey?: string
  requiresAdmin: boolean
  requiresReboot: boolean
  excludeFromPresets: boolean
  /** Human-readable summary of the actions, for a "what will this change?" disclosure. */
  changes: string[]
}

/** Per-tweak result of a scan: is the machine already in the state the tweak wants? */
export interface TweakState {
  id: string
  /** `true` applied, `false` not applied, `'partial'` some actions applied, `null` unknown. */
  applied: boolean | 'partial' | null
  /** Set when the tweak does not apply to this machine (component absent, build too old). */
  unavailable?: boolean
  /** Why the state could not be read. */
  error?: string
}

export interface TweakApplyOutcome {
  id: string
  status: 'applied' | 'already-applied' | 'failed' | 'skipped'
  /** Number of actions that succeeded, for partial failures. */
  actionsApplied: number
  actionsTotal: number
  error?: string
  requiresReboot?: boolean
}

/**
 * Reported per action over IPC so the UI can show real progress across a batch
 * that may take minutes. Lives here rather than beside the engine because the
 * preload and the renderer need the type and must not import from the main
 * process to get it.
 */
export interface TweakProgress {
  tweakId: string
  /** 1-based index of the action within its tweak. */
  action: number
  actions: number
  /** 1-based index of the tweak within the batch. */
  tweak: number
  tweaks: number
}

export interface TweakApplyRequest {
  ids: string[]
  /** Create a System Restore point before touching anything. Forced on for medium+ risk. */
  createRestorePoint: boolean
}

export interface TweakApplyResult {
  outcomes: TweakApplyOutcome[]
  restorePoint: { attempted: boolean; created: boolean; error?: string }
  rebootRequired: boolean
}

/** The lowest risk level that forces a restore point before the batch runs. */
export const RESTORE_POINT_RISK_THRESHOLD: TweakRisk = 'medium'

const RISK_ORDER: Record<TweakRisk, number> = {
  low: 0,
  medium: 1,
  high: 2,
  irreversible: 3
}

export function riskAtLeast(risk: TweakRisk, threshold: TweakRisk): boolean {
  return RISK_ORDER[risk] >= RISK_ORDER[threshold]
}

/** Whether a batch must take a restore point first. */
export function batchNeedsRestorePoint(tweaks: Pick<TweakDef, 'risk'>[]): boolean {
  return tweaks.some((t) => riskAtLeast(t.risk, RESTORE_POINT_RISK_THRESHOLD))
}

/** Whether an action describes a readable, restorable state. */
export function isStatefulAction(
  action: TweakAction
): action is Extract<TweakAction, { kind: StatefulActionKind }> {
  return (
    action.kind === 'registry-dword' ||
    action.kind === 'registry-string' ||
    action.kind === 'service-start' ||
    action.kind === 'task-enabled'
  )
}
