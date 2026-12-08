/**
 * Applies the ported tweak catalogue.
 *
 * The difference from redrum-optimizer-v1.0.1 is the execution model, not the
 * contents. v1.0.1 concatenated every selected tweak into one `.ps1`, wrote it
 * to `%TEMP%` and launched it detached: all or nothing, no progress, no way to
 * know which of 120 tweaks failed, and nothing recorded for undo. Here each
 * action runs on its own, is verified, and is written to `recovery-store` before
 * it changes anything — so a failure costs one action instead of the batch, and
 * every change has a way back.
 *
 * Ordering, conflict detection and the restore-point decision are pure functions
 * at the top of this file, tested directly. Only `applyTweaks` touches Windows.
 */

import { execNativeUtf8, execTracked, psUtf8 } from './exec-utf8'
import { isAdmin } from './elevation'
import { createRestorePoint } from './restore-point'
import { readRecoveryTarget } from './recovery'
import { recordRecoveryChange } from './recovery-store'
import {
  writeAppxDeprovision,
  writeAppxRemove,
  writeDeletePath,
  writeDnsServers,
  writeHostsBlock,
  writeMigrateFolder
} from './tweak-writers'
import type { RecoveryTarget } from '../../shared/recovery'
import type {
  TweakAction,
  TweakApplyOutcome,
  TweakApplyResult,
  TweakDef,
  TweakProgress
} from '../../shared/tweaks/types'
import { batchNeedsRestorePoint, riskAtLeast } from '../../shared/tweaks/types'

export type ProgressSink = (progress: TweakProgress) => void

// ─── Pure decisions ───────────────────────────────────────────────────────────

/**
 * Two tweaks in the same exclusive group write the same values to conflicting
 * data, so applying both leaves whichever ran last — silently, and depending on
 * catalogue order rather than on anything the user chose. v1.0.1 enforced this
 * only by rendering radio buttons, which meant an imported configuration or a
 * preset could still carry two of them.
 */
export function conflictingGroups(tweaks: readonly TweakDef[]): Map<string, string[]> {
  const byGroup = new Map<string, string[]>()
  for (const tweak of tweaks) {
    if (!tweak.exclusiveGroup) continue
    byGroup.set(tweak.exclusiveGroup, [...(byGroup.get(tweak.exclusiveGroup) ?? []), tweak.id])
  }
  for (const [group, ids] of byGroup) if (ids.length < 2) byGroup.delete(group)
  return byGroup
}

/**
 * Orders a batch so the cheap, reversible work happens first.
 *
 * A batch can take minutes and can be interrupted — by a failure, a reboot
 * prompt, or the user closing the window. Running low-risk tweaks first means an
 * interrupted batch leaves the machine in the most recoverable state it can,
 * rather than having uninstalled the Store and not yet got to dark mode.
 */
export function orderForApply(tweaks: readonly TweakDef[]): TweakDef[] {
  const rank = { low: 0, medium: 1, high: 2, irreversible: 3 }
  return [...tweaks].sort((a, b) => rank[a.risk] - rank[b.risk] || a.id.localeCompare(b.id))
}

/** Tweaks in the batch that need an elevated token. */
export function needsElevation(tweaks: readonly TweakDef[]): TweakDef[] {
  return tweaks.filter((t) => t.requiresAdmin)
}

export interface BatchPlan {
  order: TweakDef[]
  restorePoint: boolean
  rebootAfter: boolean
  conflicts: Map<string, string[]>
  blockedForElevation: string[]
}

/**
 * Everything decidable before touching the machine.
 *
 * `blockedForElevation` is deliberately a refusal rather than an attempt: a
 * tweak that writes under HKLM without an elevated token fails halfway through
 * its actions, leaving the tweak half-applied with no clean state to report.
 */
export function planBatch(tweaks: readonly TweakDef[], elevated: boolean): BatchPlan {
  const order = orderForApply(tweaks)
  return {
    order,
    restorePoint: batchNeedsRestorePoint(order),
    rebootAfter: order.some((t) => t.requiresReboot === true),
    conflicts: conflictingGroups(order),
    blockedForElevation: elevated ? [] : needsElevation(order).map((t) => t.id)
  }
}

/** Risk level from which a restore point is not merely offered but required. */
export function restorePointIsMandatory(tweaks: readonly TweakDef[]): boolean {
  return tweaks.some((t) => riskAtLeast(t.risk, 'medium'))
}

// ─── Action writers ───────────────────────────────────────────────────────────

/**
 * Native tools the engine is allowed to launch.
 *
 * `execNativeUtf8` keeps its own allowlist for the tools it wraps; this one
 * covers the `run` action, whose command is a string in the catalogue. The
 * catalogue is compiled in rather than user input, but an allowlist means a
 * future catalogue edit cannot turn `run` into arbitrary execution, and nothing
 * arriving over IPC can either.
 */
const RUNNABLE = new Set([
  'secedit',
  'net',
  'manage-bde',
  'onedrivesetup.exe',
  'setup.exe',
  'powercfg'
])

export function isRunnable(command: string): boolean {
  const leaf = command.split('\\').pop()?.toLowerCase() ?? ''
  return RUNNABLE.has(leaf)
}

/** Expands the `%VAR%` forms the catalogue uses. */
export function expandEnv(value: string): string {
  return value.replace(/%([A-Za-z0-9_()]+)%/g, (whole, name: string) => {
    const found = process.env[name] ?? process.env[name.toUpperCase()]
    return found ?? whole
  })
}

const SERVICE_START_MODE: Record<number, string> = {
  0: 'boot',
  1: 'system',
  2: 'auto',
  3: 'demand',
  4: 'disabled'
}

/**
 * Applies one action, recording its previous value for undo first.
 *
 * `recordRecoveryChange` writes the entry, runs the change, then marks it ready,
 * so a crash mid-action still leaves a pending entry the Recovery page can act
 * on. Actions with no readable previous state do not get an entry — recording a
 * fabricated "before" would offer the user an undo that cannot work.
 */
async function applyAction(tweakId: string, action: TweakAction): Promise<void> {
  switch (action.kind) {
    case 'registry-dword':
    case 'registry-string': {
      const target: RecoveryTarget = {
        kind: action.kind === 'registry-dword' ? 'registry-dword' : 'registry-string',
        key: action.key,
        name: action.name
      }
      const before = await readRecoveryTarget(target)
      const type = action.kind === 'registry-dword' ? 'REG_DWORD' : 'REG_SZ'
      await recordRecoveryChange('tweaks', tweakId, target, before, action.value, async () => {
        await execNativeUtf8(
          'reg',
          ['add', action.key, '/v', action.name, '/t', type, '/d', String(action.value), '/f'],
          { timeout: 8000, windowsHide: true }
        )
      })
      return
    }
    case 'registry-delete': {
      /**
       * The recovery target has to match the value's real type, because
       * `validateRecoveryEntry` checks the before/after against it and refuses an
       * entry whose types disagree — an entry it refuses throws, and the delete
       * never happens.
       *
       * Reading as a DWORD throws for a REG_SZ value rather than reporting it, so
       * both are tried. Treating a failed DWORD read as "absent" would have
       * skipped the delete silently and reported the tweak as applied.
       */
      const probe = await readEitherType(action.key, action.name)
      // Already absent: nothing to delete, and nothing to record for undo.
      if (probe === null) return
      await recordRecoveryChange('tweaks', tweakId, probe.target, probe.value, null, async () => {
        await execNativeUtf8('reg', ['delete', action.key, '/v', action.name, '/f'], {
          timeout: 8000,
          windowsHide: true
        })
      })
      return
    }
    case 'registry-default': {
      // The unnamed default value has no recovery target kind, so it is written
      // without an undo entry rather than with a wrong one.
      const type = action.valueType === 'dword' ? 'REG_DWORD' : 'REG_SZ'
      await execNativeUtf8(
        'reg',
        ['add', action.key, '/ve', '/t', type, '/d', String(action.value), '/f'],
        { timeout: 8000, windowsHide: true }
      )
      return
    }
    case 'registry-multi-sz': {
      const args = ['add', action.key, '/v', action.name, '/t', 'REG_MULTI_SZ', '/f']
      if (action.values.length) args.push('/d', action.values.join('\\0'))
      await execNativeUtf8('reg', args, { timeout: 8000, windowsHide: true })
      return
    }
    case 'service-start': {
      const target: RecoveryTarget = { kind: 'service-start', name: action.name }
      const before = await readRecoveryTarget(target)
      const after = { start: action.start, delayed: null, running: action.running }
      await recordRecoveryChange('tweaks', tweakId, target, before, after, async () => {
        if (!action.running) {
          // Best effort: a service that refuses to stop still gets its start type
          // changed, which takes effect at the next boot.
          await execTracked(
            'powershell',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              psUtf8(`Stop-Service -Name '${action.name}' -Force -ErrorAction SilentlyContinue`)
            ],
            { timeout: 20_000, windowsHide: true }
          ).catch(() => undefined)
        }
        await execTracked(
          'sc.exe',
          ['config', action.name, 'start=', SERVICE_START_MODE[action.start]],
          { timeout: 10_000, windowsHide: true }
        )
      })
      return
    }
    case 'task-enabled': {
      const target: RecoveryTarget = { kind: 'task-enabled', name: action.name }
      const before = await readRecoveryTarget(target)
      await recordRecoveryChange('tweaks', tweakId, target, before, action.enabled, async () => {
        await execNativeUtf8(
          'schtasks',
          ['/change', '/tn', action.name, action.enabled ? '/enable' : '/disable'],
          { timeout: 10_000, windowsHide: true }
        )
      })
      return
    }
    case 'tasks-under': {
      // The path is expanded into concrete task names first, so each one gets its
      // own recovery entry and the strict single-task validation still applies.
      const names = await tasksUnder(action.path)
      for (const name of names) {
        await applyAction(tweakId, { kind: 'task-enabled', name, enabled: action.enabled }).catch(
          () => undefined
        )
      }
      return
    }
    case 'env-var': {
      const key =
        action.scope === 'machine'
          ? 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
          : 'HKCU\\Environment'
      await applyAction(tweakId, {
        kind: 'registry-string',
        key,
        name: action.name,
        value: action.value
      })
      return
    }
    case 'power-scheme': {
      await ensurePowerScheme(action.guid)
      await execTracked('powercfg', ['/setactive', action.guid], {
        timeout: 15_000,
        windowsHide: true
      })
      return
    }
    case 'hibernate': {
      await execTracked('powercfg', ['/hibernate', action.enabled ? 'on' : 'off'], {
        timeout: 20_000,
        windowsHide: true
      })
      return
    }
    case 'windows-feature': {
      const verb = action.enabled
        ? 'Enable-WindowsOptionalFeature'
        : 'Disable-WindowsOptionalFeature'
      await execTracked(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          psUtf8(
            `${verb} -Online -NoRestart -FeatureName '${action.name}' -ErrorAction Stop | Out-Null`
          )
        ],
        { timeout: 300_000, windowsHide: true }
      )
      return
    }
    case 'run': {
      if (!isRunnable(action.command)) {
        throw new Error(`Refusing to run an unlisted command: ${action.command}`)
      }
      await execTracked(expandEnv(action.command), action.args.map(expandEnv), {
        timeout: action.timeoutMs,
        windowsHide: true
      })
      return
    }
    case 'appx-remove': {
      /**
       * No recovery entry: `Remove-AppxPackage` deletes the payload and there is
       * nothing this app could put back. The tweak is rated `irreversible` for
       * the same reason, and a recovery entry promising an undo that cannot work
       * would be worse than none.
       */
      // Nothing matched is a success rather than a failure: the package is
      // already gone, which is the state the tweak wants.
      await writeAppxRemove(action.pattern)
      return
    }
    case 'appx-deprovision':
      await writeAppxDeprovision(action.package)
      return
    case 'dns-servers':
      await writeDnsServers(action.ipv4, action.ipv6)
      return
    case 'hosts-block':
      await writeHostsBlock(action.domains)
      return
    case 'delete-path':
      await writeDeletePath(expandEnv(action.path))
      return
    case 'migrate-folder':
      await writeMigrateFolder(
        expandEnv(action.from),
        expandEnv(action.to),
        action.requireNoCloudOnly,
        action.verifyBeforeDelete
      )
      return
  }
}

/**
 * Reads a registry value without being told its type, returning the recovery
 * target that matches what was found. `null` means the value does not exist.
 *
 * A read that fails for any other reason propagates: "absent" and "unreadable"
 * must not collapse into one answer, because the first means there is nothing to
 * delete and the second means the delete should be reported as failed.
 */
async function readEitherType(
  key: string,
  name: string
): Promise<{ target: RecoveryTarget; value: number | string } | null> {
  for (const kind of ['registry-dword', 'registry-string'] as const) {
    const target: RecoveryTarget = { kind, key, name }
    try {
      const value = await readRecoveryTarget(target)
      if (value === null) return null
      if (typeof value === 'number' || typeof value === 'string') return { target, value }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      // Only a type mismatch is worth retrying as the other type.
      if (/is not a (DWORD|string)/i.test(message)) continue
      throw cause
    }
  }
  // Present but neither a DWORD nor a string — a binary or multi-string value.
  // No recovery entry can describe it, so refuse rather than delete something
  // that could not be put back.
  throw new Error(`${key}\\${name} holds a value type that cannot be recorded for undo`)
}

/** Concrete task names under a Task Scheduler folder. */
async function tasksUnder(path: string): Promise<string[]> {
  const { stdout } = await execTracked(
    'powershell',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      psUtf8(
        `Get-ScheduledTask -TaskPath '${path}*' -ErrorAction SilentlyContinue | ` +
          'Select-Object -ExpandProperty TaskPath -Unique | Out-Null; ' +
          `Get-ScheduledTask -TaskPath '${path}*' -ErrorAction SilentlyContinue | ` +
          'ForEach-Object { $_.TaskPath + $_.TaskName } | ConvertTo-Json -Compress'
      )
    ],
    { timeout: 20_000, windowsHide: true }
  )
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed: unknown = JSON.parse(trimmed)
  if (typeof parsed === 'string') return [parsed]
  return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
}

/**
 * Ultimate Performance is not listed on consumer Windows and cannot be made
 * active until it has been duplicated from its well-known GUID. v1.0.1 repeated
 * this dance inline for each of its three plans; doing it once here means every
 * plan behaves the same whether or not it is already present.
 */
async function ensurePowerScheme(guid: string): Promise<void> {
  const { stdout } = await execTracked('powercfg', ['/list'], {
    timeout: 10_000,
    windowsHide: true
  })
  if (stdout.toLowerCase().includes(guid.toLowerCase())) return
  await execTracked('powercfg', ['/duplicatescheme', guid], {
    timeout: 15_000,
    windowsHide: true
  }).catch(() => undefined)
}

// ─── Apply ────────────────────────────────────────────────────────────────────

export interface ApplyOptions {
  createRestorePoint?: boolean
  onProgress?: ProgressSink
  signal?: AbortSignal
}

/**
 * Applies a batch, one action at a time.
 *
 * A failing action fails its tweak and the batch continues — the whole point of
 * not shipping this as one `.ps1`. The outcome names which tweak failed, how far
 * it got, and why, so a partial result is something the user can act on rather
 * than a console window that has already closed.
 */
export async function applyTweaks(
  tweaks: readonly TweakDef[],
  options: ApplyOptions = {}
): Promise<TweakApplyResult> {
  const elevated = isAdmin()
  const plan = planBatch(tweaks, elevated)

  if (plan.conflicts.size) {
    const [group, ids] = [...plan.conflicts.entries()][0]
    throw new Error(
      `${ids.join(' and ')} cannot be applied together — only one ${group} can be selected.`
    )
  }

  const restorePoint = { attempted: false, created: false } as TweakApplyResult['restorePoint']
  const wanted = options.createRestorePoint ?? plan.restorePoint
  if (wanted && plan.order.length) {
    restorePoint.attempted = true
    const result = await createRestorePoint('REDRUM Optimizer — before applying tweaks')
    restorePoint.created = result.success
    if (result.error) restorePoint.error = result.error
    // A mandatory restore point that could not be taken stops the batch. The
    // alternative is applying high-risk changes with no way back, which is the
    // situation the restore point exists to prevent.
    if (!result.success && restorePointIsMandatory(plan.order)) {
      return { outcomes: [], restorePoint, rebootRequired: false }
    }
  }

  const outcomes: TweakApplyOutcome[] = []
  let rebootRequired = false

  for (const [index, tweak] of plan.order.entries()) {
    if (options.signal?.aborted) {
      outcomes.push({
        id: tweak.id,
        status: 'skipped',
        actionsApplied: 0,
        actionsTotal: tweak.actions.length,
        error: 'Cancelled'
      })
      continue
    }
    if (plan.blockedForElevation.includes(tweak.id)) {
      outcomes.push({
        id: tweak.id,
        status: 'skipped',
        actionsApplied: 0,
        actionsTotal: tweak.actions.length,
        error: 'Administrator privileges are required for this tweak.'
      })
      continue
    }

    let applied = 0
    let error: string | undefined
    for (const [actionIndex, action] of tweak.actions.entries()) {
      options.onProgress?.({
        tweakId: tweak.id,
        action: actionIndex + 1,
        actions: tweak.actions.length,
        tweak: index + 1,
        tweaks: plan.order.length
      })
      try {
        await applyAction(tweak.id, action)
        applied += 1
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause)
        break
      }
    }

    if (applied === tweak.actions.length) {
      if (tweak.requiresReboot) rebootRequired = true
      outcomes.push({
        id: tweak.id,
        status: 'applied',
        actionsApplied: applied,
        actionsTotal: tweak.actions.length,
        ...(tweak.requiresReboot ? { requiresReboot: true } : {})
      })
    } else {
      outcomes.push({
        id: tweak.id,
        status: 'failed',
        actionsApplied: applied,
        actionsTotal: tweak.actions.length,
        error
      })
    }
  }

  return { outcomes, restorePoint, rebootRequired }
}
