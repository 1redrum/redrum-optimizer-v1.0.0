/**
 * The basic / strict / extreme presets from redrum-optimizer-v1.0.1.
 *
 * The id lists are v1.0.1's, kept verbatim so a preset means the same thing it
 * did there — except that `resolvePreset` drops anything the catalogue marks
 * `excludeFromPresets`. v1.0.1 had no notion of risk, so its "Extreme" preset
 * uninstalled the Microsoft Store, uninstalled Edge, moved and deleted the
 * OneDrive folder, capped Defender's scan CPU and turned off memory integrity,
 * all from one button with no warning. Those tweaks are still available
 * individually; they are just not something a preset decides for you.
 *
 * Which ids get dropped is asserted in `presets.test.ts`, so the filtering can
 * never quietly stop working.
 */

import type { TweakDef } from './types'

export type PresetName = 'basic' | 'strict' | 'extreme'

/** Verbatim from v1.0.1, including the `group-*` ids its UI used for bundles. */
const V101_PRESETS: Record<PresetName, string[]> = {
  basic: [
    'cleanmgr',
    'cleantemp',
    'sfc',
    'consumerfeatures',
    'recall',
    'debloatedge',
    'taskbarwidgets',
    'wpbt',
    'diagaccess',
    'aigenerationaccess',
    'updatepause',
    'activityfeed',
    'wtelemetry',
    'wsearchtelemetry',
    'appexperience',
    'targetads',
    'nvidiatelemetry',
    'deliveryoptimization',
    'ultimateperformance',
    'manualservices',
    'mousedelay',
    'endtask'
  ],
  strict: [
    'cleanmgr',
    'cleantemp',
    'sfc',
    'consumerfeatures',
    'recall',
    'msstoreupdates',
    'debloatedge',
    'copilot',
    'notepadrewrite',
    'paintai',
    'aiappxpackages',
    'hideai',
    'aifiles',
    'taskbarwidgets',
    'accinfoaccess',
    'contactsaccess',
    'callhistoryaccess',
    'messagingaccess',
    'emailaccess',
    'tasksaccess',
    'diagaccess',
    'phoneaccess',
    'trustedaccess',
    'calendaraccess',
    'motionaccess',
    'radioaccess',
    'recordingsaccess',
    'screenshotborderaccess',
    'aigenerationaccess',
    'updatepause',
    'wpbt',
    'bitlocker',
    'cloudsync',
    'activityfeed',
    'screenrecording',
    'automap',
    'wtelemetry',
    'wsearchtelemetry',
    'officetelemetry',
    'appexperience',
    'wfeedback',
    'handwriting',
    'windowsdrm',
    'cloudbasedspeech',
    'targetads',
    'nvidiatelemetry',
    'powershelltelemetry',
    'deliveryoptimization',
    'ultimateperformance',
    'manualservices',
    'hags',
    'ipv6',
    'mousedelay',
    'limitdefender',
    'disableprefetch',
    'faststartup',
    'endtask',
    'filextensions',
    'hiddenfiles'
  ],
  extreme: [
    'cleanmgr',
    'cleantemp',
    'dism',
    'sfc',
    'resetnetwork',
    'thirdparty',
    'msapps',
    'xbox',
    'consumerfeatures',
    'microsoftstore',
    'msstoreupdates',
    'onedrive',
    'debloatedge',
    'group-windowsai',
    'taskbarwidgets',
    'locationaccess',
    'accinfoaccess',
    'contactsaccess',
    'callhistoryaccess',
    'messagingaccess',
    'emailaccess',
    'tasksaccess',
    'diagaccess',
    'voiceactivationaccess',
    'phoneaccess',
    'trustedaccess',
    'calendaraccess',
    'motionaccess',
    'radioaccess',
    'recordingsaccess',
    'screenshotborderaccess',
    'aigenerationaccess',
    'updatepause',
    'wpbt',
    'bitlocker',
    'cloudsync',
    'activityfeed',
    'notificationtray',
    'screenrecording',
    'automap',
    'default0user',
    'group-windowstelemetry',
    'group-3rdpartytelemetry',
    'deliveryoptimization',
    'gamebar',
    'ultimateperformance',
    'manualservices',
    'hags',
    'ipv6',
    'mousedelay',
    'limitdefender',
    'coreisolation',
    'disableprefetch',
    'storagesense',
    'wsearch',
    'faststartup',
    'endtask',
    'homegallery',
    'filextensions',
    'hiddenfiles',
    'stickykeys'
  ]
}

/**
 * v1.0.1's UI collapsed some tabs into one checkbox whose id starts with
 * `group-`. Those ids are not tweaks, so they expand to the tweaks they stood for.
 */
const GROUP_EXPANSIONS: Record<string, string[]> = {
  'group-windowsai': [
    'hideai',
    'aiappxpackages',
    'copilot',
    'recall',
    'notepadrewrite',
    'paintai',
    'aifiles'
  ],
  'group-windowstelemetry': [
    'wtelemetry',
    'wsearchtelemetry',
    'officetelemetry',
    'appexperience',
    'wfeedback',
    'handwriting',
    'windowsdrm',
    'cloudbasedspeech',
    'targetads'
  ],
  'group-3rdpartytelemetry': [
    'adobetelemetry',
    'nvidiatelemetry',
    'vscodetelemetry',
    'mediatelemetry',
    'powershelltelemetry',
    'ccleanertelemetry'
  ]
}

export interface ResolvedPreset {
  /** Tweak ids to select. */
  ids: string[]
  /** Ids v1.0.1 included that this app will not apply from a preset, with why. */
  dropped: { id: string; reason: 'excluded-from-presets' | 'omitted' | 'mapped-tool' }[]
}

/**
 * Turns a preset name into the tweaks to select on this app.
 *
 * `mappedToolIds` are v1.0.1 ids that resolve to an existing feature rather than
 * a tweak (SFC, cleanmgr, the cleaners). They are reported as dropped rather than
 * selected: a preset should not kick off a disk repair or empty the recycle bin
 * as a side effect of ticking some registry values.
 */
export function resolvePreset(
  name: PresetName,
  catalogue: ReadonlyMap<string, TweakDef>,
  omitted: Record<string, string>,
  mappedToolIds: ReadonlySet<string>
): ResolvedPreset {
  const expanded: string[] = []
  for (const id of V101_PRESETS[name]) {
    const expansion = GROUP_EXPANSIONS[id]
    if (expansion) expanded.push(...expansion)
    else expanded.push(id)
  }

  const ids: string[] = []
  const dropped: ResolvedPreset['dropped'] = []
  const seen = new Set<string>()

  for (const id of expanded) {
    if (seen.has(id)) continue
    seen.add(id)
    if (id in omitted) {
      dropped.push({ id, reason: 'omitted' })
      continue
    }
    if (mappedToolIds.has(id)) {
      dropped.push({ id, reason: 'mapped-tool' })
      continue
    }
    const tweak = catalogue.get(id)
    // An id with no tweak and no mapping is one of the Debloater bundles
    // (`msapps`, `thirdparty`, `extensions`); those are handled by the Debloater's
    // own selection, not by a tweak preset.
    if (!tweak) continue
    if (tweak.excludeFromPresets) {
      dropped.push({ id, reason: 'excluded-from-presets' })
      continue
    }
    ids.push(id)
  }

  return { ids, dropped }
}
