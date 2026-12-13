/**
 * IPC for the Optimizer — the tweak catalogue ported from
 * redrum-optimizer-v1.0.1.
 *
 * Two things this layer is responsible for and the engine deliberately is not:
 *
 *  1. **Resolving ids to tweaks.** Everything arriving here is untrusted, so an
 *     id is only ever looked up in the compiled catalogue, never used to build a
 *     command. An unknown id is reported back rather than ignored, so a stale
 *     saved selection or an imported v1.0.1 configuration tells the user what it
 *     could not resolve instead of quietly applying less than they asked for.
 *  2. **Serialising for the renderer.** `TweakDef` holds the action list, which
 *     the renderer has no business executing. It gets the view model plus a
 *     human-readable summary of what each tweak changes, so the UI can offer a
 *     "what will this do?" disclosure without being able to run anything.
 */

import { dialog, ipcMain, shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import { IPC } from '../../shared/channels'
import type { WindowGetter } from './index'
import { validateStringArray } from '../services/ipc-validation'
import { isAdmin } from '../services/elevation'
import { applyTweaks, planBatch } from '../services/tweak-engine'
import { readTweakStates } from '../services/tweak-registry'
import { ALL_TWEAKS, OMITTED, TWEAKS_BY_ID } from '../../shared/tweaks/catalog'
import { MAPPED_TOOLS, MAPPED_TOOL_IDS } from '../../shared/tweaks/tools-mapping'
import { resolvePreset, type PresetName } from '../../shared/tweaks/presets'
import { buildUnattendXml, DEFAULT_UNATTEND_OPTIONS } from '../../shared/tweaks/unattend'
import { buildTweakScript, type OmittedTweak } from '../../shared/tweaks/script'
import { readLicenseStatus } from '../services/license-status'
import { ACTIVATION_SETTINGS_URI, ACTIVATION_TROUBLESHOOT_URI } from '../../shared/license'
import type { Tweak, TweakAction, TweakApplyResult } from '../../shared/tweaks/types'

/**
 * One line per action, for the disclosure in the UI.
 *
 * v1.0.1 showed the generated PowerShell, which is honest but unreadable for
 * anyone who does not write PowerShell — and it was the only thing it showed, so
 * "what does this actually change?" had no answer short of reading a script.
 */
export function describeAction(action: TweakAction): string {
  switch (action.kind) {
    case 'registry-dword':
    case 'registry-string':
      return `Set ${action.key}\\${action.name} = ${action.value}`
    case 'registry-default':
      return `Set the default value of ${action.key} = ${action.value}`
    case 'registry-multi-sz':
      return `Clear ${action.key}\\${action.name}`
    case 'registry-delete':
      return `Remove ${action.key}\\${action.name}`
    case 'service-start': {
      const modes: Record<number, string> = {
        0: 'boot',
        1: 'system',
        2: 'automatic',
        3: 'manual',
        4: 'disabled'
      }
      return `Set the ${action.name} service to ${modes[action.start]}`
    }
    case 'task-enabled':
      return `${action.enabled ? 'Enable' : 'Disable'} the scheduled task ${action.name}`
    case 'tasks-under':
      return `${action.enabled ? 'Enable' : 'Disable'} every scheduled task under ${action.path}`
    case 'power-scheme':
      return `Activate the power plan ${action.guid}`
    case 'hibernate':
      return `Turn hibernation ${action.enabled ? 'on' : 'off'}`
    case 'appx-remove':
      return `Uninstall the app package ${action.pattern} for all users`
    case 'appx-deprovision':
      return `Stop Windows reinstalling ${action.package} for new users`
    case 'windows-feature':
      return `${action.enabled ? 'Enable' : 'Disable'} the Windows feature ${action.name}`
    case 'dns-servers':
      return action.ipv4.length
        ? `Set DNS on every connected adapter to ${[...action.ipv4, ...action.ipv6].join(', ')}`
        : 'Hand DNS back to DHCP on every connected adapter'
    case 'hosts-block':
      return `Block ${action.domains.length} domain(s) in the hosts file`
    case 'env-var':
      return `Set the ${action.scope} environment variable ${action.name} = ${action.value}`
    case 'run':
      return `Run ${action.command} ${action.args.join(' ')}`.trim()
    case 'delete-path':
      return `Delete ${action.path}`
    case 'migrate-folder':
      return `Move the contents of ${action.from} to ${action.to}`
  }
}

/** The renderer-safe view of a tweak. */
export function toViewModel(id: string): Tweak | null {
  const tweak = TWEAKS_BY_ID.get(id)
  if (!tweak) return null
  return {
    id: tweak.id,
    group: tweak.group,
    risk: tweak.risk,
    labelKey: tweak.labelKey,
    descriptionKey: tweak.descriptionKey,
    requiresAdmin: tweak.requiresAdmin,
    requiresReboot: tweak.requiresReboot === true,
    excludeFromPresets: tweak.excludeFromPresets === true,
    changes: tweak.actions.map(describeAction)
  }
}

/**
 * Turns a list of ids from the renderer into catalogue entries.
 *
 * Unknown ids come back separately instead of being dropped. An id can be
 * unknown for three reasons the user deserves to be told apart: it is the one
 * tweak this app does not carry (`installmas`), it is a v1.0.1 id that resolves
 * to an existing feature elsewhere in the app, or it is simply not a tweak.
 */
export function resolveIds(ids: string[]): {
  tweaks: ReturnType<typeof TWEAKS_BY_ID.get>[]
  unknown: { id: string; reason: 'omitted' | 'mapped-tool' | 'unknown' }[]
} {
  const tweaks: ReturnType<typeof TWEAKS_BY_ID.get>[] = []
  const unknown: { id: string; reason: 'omitted' | 'mapped-tool' | 'unknown' }[] = []
  for (const id of ids) {
    const tweak = TWEAKS_BY_ID.get(id)
    if (tweak) {
      tweaks.push(tweak)
      continue
    }
    if (id in OMITTED) unknown.push({ id, reason: 'omitted' })
    else if (MAPPED_TOOL_IDS.has(id)) unknown.push({ id, reason: 'mapped-tool' })
    else unknown.push({ id, reason: 'unknown' })
  }
  return { tweaks, unknown }
}

/** Guards every id list arriving over IPC. */
function requireIds(input: unknown): string[] {
  const ids = validateStringArray(input, 500, 64)
  if (!ids) throw new Error('Invalid tweak selection')
  return ids
}

let applying = false

/**
 * Splits unattend input into the boolean switches and the tweak ids.
 *
 * `script` and `productKey` are rejected rather than ignored. Silently dropping
 * a field the caller supplied would mean a page could ask for a product key,
 * get an answer file without one, and not know — and in `script`'s case the
 * caller would believe it had put PowerShell into the file.
 */
export function parseUnattendInput(input: unknown): {
  flags: Record<string, boolean>
  tweakIds: string[]
} {
  if (input !== undefined && (input === null || typeof input !== 'object')) {
    throw new Error('Invalid unattend options')
  }
  const supplied = (input ?? {}) as Record<string, unknown>
  const flags: Record<string, boolean> = {}
  let tweakIds: string[] = []

  for (const [key, value] of Object.entries(supplied)) {
    if (key === 'tweakIds') {
      // Same bounds the apply path uses: one selection, one validator.
      tweakIds = requireIds(value)
      continue
    }
    if (key === 'script' || key === 'productKey') {
      throw new Error(`Unattend option is not accepted over IPC: ${key}`)
    }
    if (!(key in DEFAULT_UNATTEND_OPTIONS)) throw new Error(`Unknown unattend option: ${key}`)
    if (typeof value !== 'boolean') throw new Error(`Invalid unattend option: ${key}`)
    flags[key] = value
  }
  return { flags, tweakIds }
}

export function registerTweaksIpc(getWindow: WindowGetter): void {
  ipcMain.handle(IPC.TWEAKS_LIST, () => ({
    tweaks: ALL_TWEAKS.map((t) => toViewModel(t.id)).filter((t): t is Tweak => t !== null),
    /** v1.0.1 ids that resolve to a feature this app already has. */
    mappedTools: MAPPED_TOOLS,
    /** The one tweak deliberately not carried, with the reason. */
    omitted: OMITTED,
    elevated: isAdmin()
  }))

  ipcMain.handle(IPC.TWEAKS_SCAN, async (_event, input: unknown = null) => {
    // No selection means the whole catalogue, which is what a page load wants.
    const tweaks = input === null ? ALL_TWEAKS : resolveIds(requireIds(input)).tweaks
    return readTweakStates(tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined))
  })

  /**
   * Everything decidable before touching the machine: order, whether a restore
   * point is required, whether a reboot will be needed, which tweaks are blocked
   * for want of elevation, and any conflicting pair.
   *
   * Separate from apply on purpose, so the confirmation the user sees is built
   * from the same decisions the engine will actually make rather than from the
   * UI's guess at them.
   */
  ipcMain.handle(IPC.TWEAKS_PLAN, (_event, input: unknown) => {
    const { tweaks, unknown } = resolveIds(requireIds(input))
    const resolved = tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined)
    const plan = planBatch(resolved, isAdmin())
    return {
      order: plan.order.map((t) => t.id),
      restorePoint: plan.restorePoint,
      rebootAfter: plan.rebootAfter,
      blockedForElevation: plan.blockedForElevation,
      conflicts: [...plan.conflicts.entries()].map(([group, ids]) => ({ group, ids })),
      unknown,
      /** Risk tallies, so the confirmation can lead with what matters. */
      risks: resolved.reduce<Record<string, number>>((acc, t) => {
        acc[t.risk] = (acc[t.risk] ?? 0) + 1
        return acc
      }, {})
    }
  })

  ipcMain.handle(
    IPC.TWEAKS_APPLY,
    async (_event, input: unknown, createRestorePoint: unknown): Promise<TweakApplyResult> => {
      // One batch at a time. Two concurrent batches could write the same value
      // in opposite directions, and the recovery entries would interleave into a
      // history that cannot be unwound in order.
      if (applying) throw new Error('A batch is already being applied')
      const { tweaks } = resolveIds(requireIds(input))
      const resolved = tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined)
      if (!resolved.length) throw new Error('Nothing to apply')
      if (createRestorePoint !== undefined && typeof createRestorePoint !== 'boolean') {
        throw new Error('Invalid restore point option')
      }
      applying = true
      try {
        return await applyTweaks(resolved, {
          createRestorePoint,
          onProgress: (progress) => {
            // `isDestroyed` matters: a long batch outlives a closed window, and
            // sending to a destroyed renderer throws inside the engine's loop.
            const window = getWindow()
            if (window && !window.isDestroyed()) {
              window.webContents.send(IPC.TWEAKS_PROGRESS, progress)
            }
          }
        })
      } finally {
        applying = false
      }
    }
  )

  ipcMain.handle(IPC.TWEAKS_PRESET, (_event, name: unknown) => {
    if (name !== 'basic' && name !== 'strict' && name !== 'extreme') {
      throw new Error('Unknown preset')
    }
    return resolvePreset(name as PresetName, TWEAKS_BY_ID, OMITTED, MAPPED_TOOL_IDS)
  })

  /**
   * Renders the first-logon script for the given tweaks, so the page can show
   * what the answer file will do — and, more to the point, which tweaks it
   * cannot carry — before anything is saved.
   */
  ipcMain.handle(IPC.TWEAKS_UNATTEND_SCRIPT, (_event, input: unknown) => {
    const { tweaks } = resolveIds(requireIds(input))
    const resolved = tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined)
    return buildTweakScript(resolved)
  })

  /**
   * Builds the `autounattend.xml` body.
   *
   * The renderer names tweaks; it never sends the script. The PowerShell that
   * Setup runs elevated at first logon is assembled here from the compiled-in
   * catalogue, so there is no path by which text from a renderer — or from
   * anything that can talk to one — ends up in that file. `UnattendOptions`
   * still has a `script` field because the generator is a pure function with
   * its own tests; it is simply not reachable over IPC.
   *
   * Writing the file to disk is the save handler below, not this one: keeping
   * the build pure means the answer file can be shown before it is saved.
   */
  ipcMain.handle(IPC.TWEAKS_UNATTEND, (_event, options: unknown) => {
    const { flags, tweakIds } = parseUnattendInput(options)
    const { tweaks } = resolveIds(tweakIds)
    const resolved = tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined)
    const { script } = buildTweakScript(resolved)
    return buildUnattendXml({ ...DEFAULT_UNATTEND_OPTIONS, ...flags, script })
  })

  /**
   * Saves an answer file the user has just reviewed.
   *
   * The XML is rebuilt here from the same ids rather than accepted from the
   * renderer: a save handler that writes whatever arrives is a file-write
   * primitive, and the path comes from the user's own dialog.
   */
  ipcMain.handle(IPC.TWEAKS_UNATTEND_SAVE, async (_event, options: unknown) => {
    const { flags, tweakIds } = parseUnattendInput(options)
    const { tweaks } = resolveIds(tweakIds)
    const resolved = tweaks.filter((t): t is NonNullable<typeof t> => t !== undefined)
    const { script, omitted } = buildTweakScript(resolved)
    const xml = buildUnattendXml({ ...DEFAULT_UNATTEND_OPTIONS, ...flags, script })

    const win = getWindow()
    const dialogOptions: Electron.SaveDialogOptions = {
      title: 'Save autounattend.xml',
      // Setup only looks for this exact name at the root of the media.
      defaultPath: 'autounattend.xml',
      filters: [{ name: 'Answer file', extensions: ['xml'] }]
    }
    const result =
      process.platform === 'darwin' || !win
        ? await dialog.showSaveDialog(dialogOptions)
        : await dialog.showSaveDialog(win, dialogOptions)
    if (result.canceled || !result.filePath) return null

    // UTF-8 with a BOM: Windows Setup reads the answer file as ANSI without one,
    // which mangles any non-ASCII character in a path or a product key.
    await writeFile(result.filePath, '\ufeff' + xml, 'utf-8')
    return { path: result.filePath, omitted }
  })

  ipcMain.handle(IPC.LICENSE_STATUS, () => readLicenseStatus())

  /**
   * Opens Microsoft's own activation page. The two URIs are constants rather
   * than anything the renderer supplies: `shell.openExternal` will launch any
   * protocol handler the machine has registered, so a URI arriving over IPC is
   * a way to start arbitrary programs.
   */
  ipcMain.handle(IPC.LICENSE_OPEN_ACTIVATION, async (_event, troubleshoot: unknown) => {
    if (troubleshoot !== undefined && typeof troubleshoot !== 'boolean') {
      throw new Error('Invalid activation target')
    }
    await shell.openExternal(troubleshoot ? ACTIVATION_TROUBLESHOOT_URI : ACTIVATION_SETTINGS_URI)
  })
}
