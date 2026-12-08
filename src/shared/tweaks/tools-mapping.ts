/**
 * The seven v1.0.1 "Tools" entries that v1.0.0 already implements.
 *
 * These are not ported as tweaks. Every one of them exists in this app already,
 * behind a scan-then-review flow with exclusion rules, size reporting, a deletion
 * log and an undo path — and every one of them is a blind
 * `Remove-Item -Recurse -Force` in v1.0.1. Re-implementing them as tweaks would
 * mean shipping two code paths for the same job where the new one is the worse
 * one, which is the duplication this integration exists to avoid.
 *
 * So the Optimizer page surfaces them as links into the feature that already
 * does the work. The mapping is data so the UI cannot drift from it, and a test
 * asserts every channel named here is a channel that exists.
 *
 * Specifically worth not porting:
 *
 *  - `cleantemp` deletes `%LOCALAPPDATA%\Temp` itself rather than its contents,
 *    and wipes `%SystemRoot%\Prefetch` with no regard for whether SysMain is
 *    running. The rule-driven cleaner handles both correctly.
 *  - `browserhistory` force-deletes Chrome, Edge, Firefox and Brave profile files
 *    — History, Cookies, places.sqlite — while the browser may be open, which
 *    corrupts the profile rather than clearing it. The browser cleaner checks for
 *    running processes first.
 *  - `cleanmgr /verylowdisk` runs Windows' own cleanup with *every* handler
 *    enabled and no confirmation, which includes the Windows.old folder and
 *    previous-version rollback data.
 */

import { IPC } from '../channels'

export interface MappedTool {
  /** The id v1.0.1 used, kept so an imported v1.0.1 config still resolves. */
  v101Id: string
  labelKey: string
  /** Route in the renderer that owns this capability. */
  route: string
  /** The channel that actually performs it, for the "run it now" affordance. */
  channel: string
  /** Why it is not a tweak, shown in the UI as a one-liner. */
  reasonKey: string
}

export const MAPPED_TOOLS: MappedTool[] = [
  {
    v101Id: 'cleantemp',
    labelKey: 'tweaks.cleantemp.label',
    route: '/cleaner',
    channel: IPC.SYSTEM_CLEAN,
    reasonKey: 'tweaks.cleantemp.mappedReason'
  },
  {
    v101Id: 'cleanmgr',
    labelKey: 'tweaks.cleanmgr.label',
    route: '/disk-maintenance',
    channel: IPC.SYSTEM_CLEAN,
    reasonKey: 'tweaks.cleanmgr.mappedReason'
  },
  {
    v101Id: 'emptyrecycle',
    labelKey: 'tweaks.emptyrecycle.label',
    route: '/cleaner',
    channel: IPC.RECYCLE_BIN_CLEAN,
    reasonKey: 'tweaks.emptyrecycle.mappedReason'
  },
  {
    v101Id: 'browserhistory',
    labelKey: 'tweaks.browserhistory.label',
    route: '/privacy-shield',
    channel: IPC.BROWSER_CLEAN,
    reasonKey: 'tweaks.browserhistory.mappedReason'
  },
  {
    v101Id: 'sfc',
    labelKey: 'tweaks.sfc.label',
    route: '/disk-repair',
    channel: IPC.DISK_REPAIR_SFC,
    reasonKey: 'tweaks.sfc.mappedReason'
  },
  {
    v101Id: 'dism',
    labelKey: 'tweaks.dism.label',
    route: '/disk-repair',
    channel: IPC.DISK_REPAIR_DISM,
    reasonKey: 'tweaks.dism.mappedReason'
  },
  {
    v101Id: 'resetnetwork',
    labelKey: 'tweaks.resetnetwork.label',
    route: '/network-cleanup',
    channel: IPC.NETWORK_CLEAN,
    reasonKey: 'tweaks.resetnetwork.mappedReason'
  }
]

/** Every v1.0.1 id that resolves to an existing feature rather than a tweak. */
export const MAPPED_TOOL_IDS = new Set(MAPPED_TOOLS.map((t) => t.v101Id))
