import { describe, expect, it } from 'vitest'
import { ALL_TWEAKS, TWEAKS_BY_ID, OMITTED, MERGED_INTO_DEBLOATER } from './catalog'
import { MAPPED_TOOL_IDS, MAPPED_TOOLS } from './tools-mapping'
import { MERGED_DEBLOATER_PACKAGES } from './catalog/appx'
import { MANUAL_SERVICES, MANUAL_SERVICE_DENYLIST, V101_MANUAL_SERVICES } from './catalog/services'
import { resolvePreset, type PresetName } from './presets'
import { IPC } from '../channels'
import { batchNeedsRestorePoint, isStatefulAction } from './types'

/**
 * Every id v1.0.1 offered. Hardcoded rather than read from the v1.0.1 checkout,
 * because that repo is reference material that is not present in CI — and
 * freezing the list is the point: it is the contract "nothing was lost", and it
 * should only ever change by a deliberate edit.
 */
const V101_TWEAK_IDS = [
  'microsoftstore',
  'msstoreupdates',
  'onedrive',
  'debloatedge',
  'debloatbrave',
  'edge',
  'copilot',
  'widgets',
  'thirdparty',
  'extensions',
  'msapps',
  'xbox',
  'consumerfeatures',
  'recall',
  'notepadrewrite',
  'paintai',
  'aiappxpackages',
  'hideai',
  'aifiles',
  'iexplorer',
  'hyperv',
  'faxscan',
  'mediaplayer',
  'wsearch',
  'wtelemetry',
  'wsearchtelemetry',
  'officetelemetry',
  'appexperience',
  'windowsdrm',
  'cloudbasedspeech',
  'wfeedback',
  'handwriting',
  'targetads',
  'adobetelemetry',
  'nvidiatelemetry',
  'vscodetelemetry',
  'mediatelemetry',
  'powershelltelemetry',
  'ccleanertelemetry',
  'adobeupdates',
  'defaultupdate',
  'securityupdate',
  'disableupdate',
  'deliveryoptimization',
  'meteredconnection',
  'driverupdates',
  'googleupdates',
  'locationaccess',
  'cameraccess',
  'microphoneaccess',
  'systemaccess',
  'accinfoaccess',
  'contactsaccess',
  'callhistoryaccess',
  'messagingaccess',
  'notificationaccess',
  'emailaccess',
  'tasksaccess',
  'diagaccess',
  'voiceactivationaccess',
  'phoneaccess',
  'trustedaccess',
  'calendaraccess',
  'motionaccess',
  'radioaccess',
  'screenshotborderaccess',
  'recordingsaccess',
  'aigenerationaccess',
  'updatepause',
  'wpbt',
  'backgroundapps',
  'bitlocker',
  'cloudsync',
  'activityfeed',
  'notificationtray',
  'screenrecording',
  'automap',
  'default0user',
  'lockscreencamera',
  'biometrics',
  'googledns',
  'cloudflaredns',
  'quad9dns',
  'opendns',
  'adguardns',
  'cleantemp',
  'cleanmgr',
  'emptyrecycle',
  'browserhistory',
  'sfc',
  'dism',
  'resetnetwork',
  'balanced',
  'highperformance',
  'ultimateperformance',
  'transparency',
  'manualservices',
  'mousedelay',
  'hags',
  'ipv6',
  'storagesense',
  'faststartup',
  'disablehibernation',
  'limitdefender',
  'coreisolation',
  'disableprefetch',
  'darkmode',
  'filextensions',
  'hiddenfiles',
  'fullscreenoptimizations',
  'windowedoptimizations',
  'mouseacc',
  'gamemode',
  'gamebar',
  'classicmenu',
  'endtask',
  'recentapps',
  'homegallery',
  'mpo',
  'taskbarleft',
  'utctime',
  'stickykeys',
  'taskbarwidgets',
  'numlockstartup',
  'snapflyout',
  'detailedbsod',
  'verboselogon',
  // UI-only in v1.0.1: no entry in scripts.ts.
  'restorepoint',
  'installmas'
]

/**
 * `restorepoint` is not a tweak in this app either — taking a restore point is a
 * property of applying a batch (`TweakApplyRequest.createRestorePoint`), forced
 * on for anything medium risk or above, rather than something the user ticks and
 * might forget.
 */
const HANDLED_BY_ENGINE = new Set(['restorepoint'])

describe('coverage of redrum-optimizer-v1.0.1', () => {
  it('accounts for every tweak v1.0.1 offered', () => {
    const unaccounted = V101_TWEAK_IDS.filter(
      (id) =>
        !TWEAKS_BY_ID.has(id) &&
        !MAPPED_TOOL_IDS.has(id) &&
        !(id in OMITTED) &&
        !MERGED_INTO_DEBLOATER.includes(id as (typeof MERGED_INTO_DEBLOATER)[number]) &&
        !HANDLED_BY_ENGINE.has(id)
    )
    expect(unaccounted).toEqual([])
  })

  it('omits exactly one tweak, and says why', () => {
    expect(Object.keys(OMITTED)).toEqual(['installmas'])
    expect(OMITTED.installmas).toMatch(/activation/i)
  })

  /**
   * Three of these exist because a v1.0.1 behaviour was split out rather than
   * dropped: the destructive half of a tweak became its own, labelled entry so it
   * can be chosen deliberately instead of arriving as a side effect.
   */
  it('adds nothing to the catalogue that v1.0.1 did not have, bar the documented extras', () => {
    const extras = ALL_TWEAKS.map((t) => t.id)
      .filter((id) => !V101_TWEAK_IDS.includes(id))
      .sort()
    expect(extras).toEqual([
      // v1.0.1 offered five DNS providers and no way back to DHCP, so choosing
      // one was a one-way door.
      'dnsautomatic',
      // The unfiltered 190-service list, as v1.0.1 applied it. `manualservices`
      // is the same list minus the services the app itself depends on.
      'manualservicesfull',
      // The `secedit /configure` that v1.0.1 ran as the last line of
      // `defaultupdate`, where it silently reset the whole local security policy.
      'resetsecuritypolicy'
    ])
  })

  it('offers both the filtered and unfiltered service lists, and says which is which', () => {
    const filtered = TWEAKS_BY_ID.get('manualservices')
    const full = TWEAKS_BY_ID.get('manualservicesfull')
    expect(filtered?.actions.length).toBeLessThan(full!.actions.length)
    // The unfiltered one is the only place the app-critical services appear.
    const fullNames = full!.actions.flatMap((a) => (a.kind === 'service-start' ? [a.name] : []))
    for (const name of ['VSS', 'PlugPlay', 'Appinfo', 'TrustedInstaller']) {
      expect(fullNames, name).toContain(name)
    }
    expect(full?.excludeFromPresets).toBe(true)
  })

  it('keeps the OneDrive migration guarded rather than dropped', () => {
    const onedrive = TWEAKS_BY_ID.get('onedrive')
    const migrate = onedrive?.actions.find((a) => a.kind === 'migrate-folder')
    expect(migrate).toBeDefined()
    // Both guards are what separate this from v1.0.1's unconditional robocopy
    // /mov followed by a forced recursive delete.
    if (migrate?.kind === 'migrate-folder') {
      expect(migrate.requireNoCloudOnly).toBe(true)
      expect(migrate.verifyBeforeDelete).toBe(true)
    }
    // The files must move before OneDrive is uninstalled.
    const migrateAt = onedrive!.actions.findIndex((a) => a.kind === 'migrate-folder')
    const uninstallAt = onedrive!.actions.findIndex((a) => a.kind === 'run')
    expect(migrateAt).toBeLessThan(uninstallAt)
  })

  it('has unique ids across every catalogue file', () => {
    const ids = ALL_TWEAKS.map((t) => t.id)
    expect(TWEAKS_BY_ID.size).toBe(ids.length)
  })

  it('points every mapped tool at a channel that exists', () => {
    const channels = new Set<string>(Object.values(IPC))
    for (const tool of MAPPED_TOOLS) expect(channels, tool.v101Id).toContain(tool.channel)
  })

  it('merges the 31 packages v1.0.1 knew about into the Debloater catalogue', () => {
    expect(MERGED_DEBLOATER_PACKAGES.length).toBeGreaterThanOrEqual(31)
    const names = MERGED_DEBLOATER_PACKAGES.map((p) => p.packageName)
    expect(new Set(names).size).toBe(names.length)
  })

  it('warns about every media extension whose removal breaks something visible', () => {
    for (const pkg of ['HEIFImageExtension', 'HEVCVideoExtension', 'VP9VideoExtensions']) {
      const entry = MERGED_DEBLOATER_PACKAGES.find((p) => p.packageName.includes(pkg))
      expect(entry?.removalBreaks, pkg).toBeTruthy()
    }
  })
})

describe('catalogue invariants', () => {
  it('gives every tweak an id, a label key and at least one action', () => {
    for (const tweak of ALL_TWEAKS) {
      expect(tweak.id, 'id').toMatch(/^[a-z0-9]+$/)
      expect(tweak.labelKey).toBe(`tweaks.${tweak.id}.label`)
      expect(tweak.actions.length, tweak.id).toBeGreaterThan(0)
    }
  })

  it('rates every Appx removal irreversible, because the payload is gone', () => {
    for (const tweak of ALL_TWEAKS) {
      if (tweak.actions.some((a) => a.kind === 'appx-remove')) {
        expect(tweak.risk, tweak.id).toBe('irreversible')
      }
    }
  })

  it('keeps every irreversible tweak out of the presets', () => {
    for (const tweak of ALL_TWEAKS) {
      if (tweak.risk === 'irreversible') {
        // Either excluded outright, or it survives only because its actions are
        // all restorable despite the rating — which must not happen silently.
        expect(tweak.excludeFromPresets || tweak.actions.every(isStatefulAction), tweak.id).toBe(
          true
        )
      }
    }
  })

  it('forces a restore point for any batch holding a medium-or-worse tweak', () => {
    expect(batchNeedsRestorePoint([{ risk: 'low' }])).toBe(false)
    expect(batchNeedsRestorePoint([{ risk: 'low' }, { risk: 'medium' }])).toBe(true)
    expect(batchNeedsRestorePoint([{ risk: 'irreversible' }])).toBe(true)
  })

  it('needs elevation for every tweak that writes under HKLM or touches a service', () => {
    for (const tweak of ALL_TWEAKS) {
      const needsIt = tweak.actions.some(
        (a) =>
          ('key' in a && a.key.toUpperCase().startsWith('HKLM')) ||
          a.kind === 'service-start' ||
          a.kind === 'windows-feature' ||
          a.kind === 'power-scheme' ||
          a.kind === 'hibernate' ||
          a.kind === 'dns-servers' ||
          a.kind === 'hosts-block'
      )
      if (needsIt) expect(tweak.requiresAdmin, tweak.id).toBe(true)
    }
  })

  it('marks the tweaks that only take effect after a restart', () => {
    for (const tweak of ALL_TWEAKS) {
      if (tweak.actions.some((a) => a.kind === 'windows-feature')) {
        expect(tweak.requiresReboot, tweak.id).toBe(true)
      }
    }
  })

  it('keeps mutually exclusive tweaks in sibling groups rather than letting both apply', () => {
    const groups = new Map<string, string[]>()
    for (const tweak of ALL_TWEAKS) {
      if (!tweak.exclusiveGroup) continue
      groups.set(tweak.exclusiveGroup, [...(groups.get(tweak.exclusiveGroup) ?? []), tweak.id])
    }
    expect(groups.get('power-plan')).toHaveLength(3)
    expect(groups.get('dns')).toHaveLength(6)
    expect(groups.get('update-policy')).toHaveLength(3)
  })
})

describe('the manualservices safety filter', () => {
  it('drops every service Windows cannot be reconfigured without', () => {
    for (const name of Object.keys(MANUAL_SERVICE_DENYLIST)) {
      expect(MANUAL_SERVICES, name).not.toContain(name)
    }
  })

  it('never reconfigures VSS, which the restore point itself depends on', () => {
    expect(MANUAL_SERVICES).not.toContain('VSS')
    expect(MANUAL_SERVICES).not.toContain('swprv')
  })

  it('never reconfigures PlugPlay, TrustedInstaller or the Windows Installer', () => {
    for (const name of ['PlugPlay', 'TrustedInstaller', 'msiserver']) {
      expect(MANUAL_SERVICES).not.toContain(name)
    }
  })

  it('leaves Defender network protection alone — it is a security control', () => {
    expect(MANUAL_SERVICES).not.toContain('WdNisSvc')
    expect(MANUAL_SERVICES).not.toContain('webthreatdefsvc')
  })

  it('keeps the rest of the v1.0.1 list', () => {
    expect(MANUAL_SERVICES.length).toBe(
      V101_MANUAL_SERVICES.length - Object.keys(MANUAL_SERVICE_DENYLIST).length
    )
    expect(MANUAL_SERVICES).toContain('RetailDemo')
    expect(MANUAL_SERVICES).toContain('dmwappushservice')
  })

  it('gives a reason for every exclusion, so the UI can explain itself', () => {
    for (const [name, reason] of Object.entries(MANUAL_SERVICE_DENYLIST)) {
      expect(reason.length, name).toBeGreaterThan(10)
    }
  })
})

describe('presets', () => {
  const resolve = (name: PresetName) => resolvePreset(name, TWEAKS_BY_ID, OMITTED, MAPPED_TOOL_IDS)

  it.each(['basic', 'strict', 'extreme'] as const)('resolves %s to real tweaks only', (name) => {
    const { ids } = resolve(name)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) expect(TWEAKS_BY_ID.has(id), id).toBe(true)
  })

  it('selects no tweak that is excluded from presets', () => {
    for (const name of ['basic', 'strict', 'extreme'] as const) {
      for (const id of resolve(name).ids) {
        expect(TWEAKS_BY_ID.get(id)?.excludeFromPresets, `${name}/${id}`).not.toBe(true)
      }
    }
  })

  /**
   * The headline difference from v1.0.1: its Extreme preset uninstalled the
   * Store, uninstalled Edge, emptied the OneDrive folder, capped Defender and
   * turned off memory integrity, all unannounced.
   */
  it('drops the tweaks v1.0.1 would have applied unannounced from Extreme', () => {
    const { ids, dropped } = resolve('extreme')
    const droppedIds = dropped.map((d) => d.id)
    for (const id of [
      'microsoftstore',
      'onedrive',
      'bitlocker',
      'manualservices',
      'limitdefender',
      'coreisolation'
    ]) {
      expect(ids, id).not.toContain(id)
      expect(droppedIds, id).toContain(id)
    }
  })

  it('reports a dropped id with a reason rather than ignoring it', () => {
    for (const name of ['basic', 'strict', 'extreme'] as const) {
      for (const entry of resolve(name).dropped) {
        expect(['excluded-from-presets', 'omitted', 'mapped-tool']).toContain(entry.reason)
      }
    }
  })

  it('routes the preset entries that are really existing features out of the batch', () => {
    const { dropped } = resolve('extreme')
    const mapped = dropped.filter((d) => d.reason === 'mapped-tool').map((d) => d.id)
    expect(mapped).toContain('cleanmgr')
    expect(mapped).toContain('sfc')
    expect(mapped).toContain('resetnetwork')
  })

  it('expands the group-* ids v1.0.1 used for bundled toggles', () => {
    const { ids } = resolve('extreme')
    // group-windowsai stood for the seven Windows AI tweaks.
    expect(ids).toContain('hideai')
    expect(ids).toContain('notepadrewrite')
    // group-3rdpartytelemetry stood for six vendor telemetry tweaks.
    expect(ids).toContain('vscodetelemetry')
    for (const id of ids) expect(id.startsWith('group-'), id).toBe(false)
  })
})
