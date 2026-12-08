/**
 * Update policy, encryption, leftover accounts and third-party telemetry —
 * the remaining hand-written tweaks ported from redrum-optimizer-v1.0.1.
 */

import type { TweakDef } from '../types'
import { REGISTRY_PARTIALS } from './registry-partials'
import { START } from './services'

/**
 * Adobe telemetry and licensing endpoints.
 *
 * v1.0.1 did this by downloading `https://a.dove.isdumb.one/list.txt` at apply
 * time and appending whatever came back to %SystemRoot%\System32\drivers\etc\hosts.
 * That is a remote-controlled write to the one file that overrides DNS for the
 * whole machine: anyone who controls that domain — or anyone able to intercept
 * the response — can redirect any hostname on every PC that ran the tweak, and
 * nothing in the app would show it happened.
 *
 * So the list is vendored here instead. It is reviewable in the diff, it cannot
 * change under the user's feet, and the engine writes it inside a delimited block
 * so reverting removes precisely these lines and nothing a user added by hand.
 */
const ADOBE_TELEMETRY_HOSTS = [
  'adobe-dns.adobe.io',
  'adobe-dns-1.adobe.io',
  'adobe-dns-2.adobe.io',
  'adobe-dns-3.adobe.io',
  'adobe-dns-4.adobe.io',
  'activate.adobe.com',
  'practivate.adobe.com',
  'practivate.adobe.ntp',
  'lmlicenses.wip4.adobe.com',
  'lm.licenses.adobe.com',
  'na1r.services.adobe.com',
  'na2m-pr.services.adobe.com',
  'hlrcv.stage.adobe.com',
  'wip1.adobe.com',
  'wip2.adobe.com',
  'wip3.adobe.com',
  'wip4.adobe.com',
  '3dns.adobe.com',
  '3dns-1.adobe.com',
  '3dns-2.adobe.com',
  '3dns-3.adobe.com',
  '3dns-4.adobe.com',
  'ereg.adobe.com',
  'ereg.wip.adobe.com',
  'cc-api-data.adobe.io',
  'prod.adobegenuine.com',
  'genuine.adobe.com',
  'ic.adobe.io',
  'assets.adobedtm.com'
]

export const SYSTEM_TWEAKS: TweakDef[] = [
  {
    id: 'defaultupdate',
    group: 'telemetry',
    risk: 'medium',
    labelKey: 'tweaks.defaultupdate.label',
    /**
     * Puts Windows Update back to how Windows ships it, undoing whatever
     * `securityupdate` or `disableupdate` set.
     *
     * One thing from v1.0.1 is deliberately not ported: its script ended with
     *
     *   secedit /configure /cfg %SystemRoot%\inf\defltbase.inf /db defltbase.sdb
     *
     * which resets the machine's entire local security policy to Windows
     * defaults — password and lockout policy, audit policy, user rights, service
     * permissions. None of that is update configuration, it is unrelated to the
     * radio button the user clicked, and on this app it would silently wipe
     * anything the System Hardening page had applied. The update policy is reset
     * by removing the policy keys, which is what actually does the job.
     */
    descriptionKey: 'tweaks.defaultupdate.description',
    requiresAdmin: true,
    exclusiveGroup: 'update-policy',
    actions: [
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU',
        name: 'NoAutoUpdate'
      },
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU',
        name: 'AUOptions'
      },
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization',
        name: 'DODownloadMode'
      },
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings',
        name: 'BranchReadinessLevel'
      },
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings',
        name: 'DeferFeatureUpdatesPeriodInDays'
      },
      {
        kind: 'registry-delete',
        key: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings',
        name: 'FlightSettingsMaxPauseDays'
      },
      { kind: 'service-start', name: 'BITS', start: START.manual, running: false },
      { kind: 'service-start', name: 'wuauserv', start: START.manual, running: false },
      { kind: 'service-start', name: 'UsoSvc', start: START.automatic, running: true },
      { kind: 'service-start', name: 'WaaSMedicSvc', start: START.manual, running: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\InstallService\\', enabled: true },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\UpdateOrchestrator\\', enabled: true },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\UpdateAssistant\\', enabled: true },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\WaaSMedic\\', enabled: true },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\WindowsUpdate\\', enabled: true },
      { kind: 'tasks-under', path: '\\Microsoft\\WindowsUpdate\\', enabled: true }
    ]
  },
  {
    id: 'disableupdate',
    group: 'telemetry',
    risk: 'high',
    labelKey: 'tweaks.disableupdate.label',
    /**
     * Stops Windows Update completely: no security patches, ever, until it is
     * turned back on. Rated high and excluded from every preset — a user who
     * clicks "Extreme" should not silently stop receiving security updates.
     *
     * v1.0.1 also force-deleted %SystemRoot%\SoftwareDistribution. That is not
     * ported: the folder is Windows' own update cache, deleting it while BITS and
     * wuauserv are mid-write is how update stores get corrupted, and the clean way
     * to reclaim that space is already in this app under Disk Maintenance.
     */
    descriptionKey: 'tweaks.disableupdate.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    exclusiveGroup: 'update-policy',
    actions: [
      ...REGISTRY_PARTIALS.disableupdate,
      { kind: 'service-start', name: 'BITS', start: START.disabled, running: false },
      { kind: 'service-start', name: 'wuauserv', start: START.disabled, running: false },
      { kind: 'service-start', name: 'UsoSvc', start: START.disabled, running: false },
      { kind: 'service-start', name: 'WaaSMedicSvc', start: START.disabled, running: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\InstallService\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\UpdateOrchestrator\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\UpdateAssistant\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\WaaSMedic\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\WindowsUpdate\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\WindowsUpdate\\', enabled: false }
    ]
  },
  {
    id: 'bitlocker',
    group: 'privacy',
    risk: 'high',
    labelKey: 'tweaks.bitlocker.label',
    /**
     * Blocks automatic device encryption and decrypts the system drive.
     *
     * The registry flag alone is harmless; the decryption is not, and it is the
     * reason this is rated high and kept out of the presets. Decrypting takes
     * hours on a large drive, cannot be meaningfully interrupted, and leaves the
     * machine's data readable to anyone who removes the disk. The engine refuses
     * to start it when the drive is unlocked with a key the user has not backed
     * up anywhere this app can see.
     */
    descriptionKey: 'tweaks.bitlocker.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      ...REGISTRY_PARTIALS.bitlocker,
      {
        kind: 'run',
        command: 'manage-bde',
        args: ['-off', '%SystemDrive%'],
        timeoutMs: 60_000
      }
    ]
  },
  {
    id: 'default0user',
    group: 'privacy',
    risk: 'low',
    labelKey: 'tweaks.default0user.label',
    /**
     * `defaultuser0` is the placeholder account Windows Setup creates and should
     * delete at the end of OOBE; it being left behind is a known Setup bug. There
     * is nothing to read back and nothing to restore, so this is a one-shot.
     */
    descriptionKey: 'tweaks.default0user.description',
    requiresAdmin: true,
    actions: [
      {
        kind: 'run',
        command: 'net',
        args: ['user', 'defaultuser0', '/delete'],
        timeoutMs: 30_000
      }
    ]
  },
  {
    id: 'resetsecuritypolicy',
    group: 'tools',
    risk: 'high',
    labelKey: 'tweaks.resetsecuritypolicy.label',
    /**
     * `secedit /configure /cfg %SystemRoot%\inf\defltbase.inf /db defltbase.sdb`
     * — resets the machine's entire local security policy to Windows defaults:
     * password and lockout policy, audit policy, user rights assignment, service
     * and registry permissions.
     *
     * This ran as the last line of v1.0.1's `defaultupdate`, so clicking the
     * "default" update radio also wiped the machine's security policy. Here it is
     * its own tweak, named for what it does, because that is the only way a user
     * can choose it on purpose — and it wipes anything the System Hardening page
     * has applied, which is worth knowing before rather than after.
     */
    descriptionKey: 'tweaks.resetsecuritypolicy.description',
    requiresAdmin: true,
    requiresReboot: true,
    excludeFromPresets: true,
    actions: [
      {
        kind: 'run',
        command: 'secedit',
        args: [
          '/configure',
          '/cfg',
          '%SystemRoot%\\inf\\defltbase.inf',
          '/db',
          'defltbase.sdb',
          '/verbose'
        ],
        timeoutMs: 300_000
      }
    ]
  },
  {
    id: 'adobetelemetry',
    group: 'telemetry',
    risk: 'medium',
    labelKey: 'tweaks.adobetelemetry.label',
    descriptionKey: 'tweaks.adobetelemetry.description',
    requiresAdmin: true,
    actions: [{ kind: 'hosts-block', domains: ADOBE_TELEMETRY_HOSTS }]
  },
  {
    id: 'powershelltelemetry',
    group: 'telemetry',
    risk: 'low',
    labelKey: 'tweaks.powershelltelemetry.label',
    /**
     * v1.0.1 ran `setx POWERSHELL_TELEMETRY_OPTOUT 1`, which writes a *user*
     * variable, so the opt-out only applied to the account that ran the tool.
     * Machine scope covers every account and scheduled task on the box, which is
     * what someone turning this on is asking for.
     */
    descriptionKey: 'tweaks.powershelltelemetry.description',
    requiresAdmin: true,
    actions: [
      { kind: 'env-var', name: 'POWERSHELL_TELEMETRY_OPTOUT', value: '1', scope: 'machine' }
    ]
  }
]
