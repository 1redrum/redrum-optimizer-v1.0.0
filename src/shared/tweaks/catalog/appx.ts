/**
 * Appx (Store app) removals, ported from redrum-optimizer-v1.0.1.
 *
 * Every tweak here is rated `irreversible`: `Remove-AppxPackage` deletes the
 * payload, and getting the app back needs the Store or a provisioning package
 * this tool does not have. v1.0.1 drew no distinction between these and a
 * registry flag, so "Extreme" silently uninstalled the Microsoft Store itself
 * — after which the other Appx removals can no longer be undone at all.
 *
 * The package *lists* v1.0.1 bundled into single toggles (`msapps`, `thirdparty`,
 * `extensions`, `aiappxpackages`) are not reproduced as all-or-nothing switches.
 * v1.0.0 already ships a Debloater with 112 individually selectable packages and
 * per-package metadata, so the 31 packages v1.0.1 knew about and it did not are
 * merged into that catalogue instead — see MERGED_DEBLOATER_PACKAGES below.
 * Duplicating them as a second, blunter UI is exactly the kind of overlap this
 * integration is supposed to remove.
 */

import type { TweakDef } from '../types'
import type { BloatwareApp } from '../../types'
import { REGISTRY_PARTIALS } from './registry-partials'

/**
 * Packages present in v1.0.1 but missing from v1.0.0's Debloater catalogue.
 *
 * Shaped to drop straight into `KNOWN_BLOATWARE` in
 * `main/ipc/debloater.ipc.ts`, so each one gains the same per-package selection,
 * publisher and description every other entry has, rather than hiding behind the
 * three all-or-nothing switches v1.0.1 used for them.
 *
 * `removalBreaks` is the field v1.0.1 had no equivalent of, and the reason this
 * merge is worth doing at all: it records a consequence the user will notice and
 * will not connect back to this tool.
 */
export interface MergedPackage {
  packageName: string
  name: string
  publisher: string
  category: BloatwareApp['category']
  description: string
  /** Set when uninstalling has a visible consequence. Never preselected. */
  removalBreaks?: string
}
export const MERGED_DEBLOATER_PACKAGES: MergedPackage[] = [
  // Microsoft apps and components
  {
    packageName: 'Microsoft.3DBuilder',
    name: '3D Builder',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: '3D modelling app retired by Microsoft in 2019'
  },
  {
    packageName: 'Microsoft.AppConnector',
    name: 'App Connector',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Deprecated app-linking service'
  },
  {
    packageName: 'Microsoft.BingFoodAndDrink',
    name: 'Bing Food & Drink',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued Bing content app'
  },
  {
    packageName: 'Microsoft.BingHealthAndFitness',
    name: 'Bing Health & Fitness',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued Bing content app'
  },
  {
    packageName: 'Microsoft.BingTranslator',
    name: 'Bing Translator',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Superseded by the web version'
  },
  {
    packageName: 'Microsoft.BingTravel',
    name: 'Bing Travel',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued Bing content app'
  },
  {
    packageName: 'Microsoft.BingFinance',
    name: 'Bing Finance',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued Bing content app'
  },
  {
    packageName: 'Microsoft.BingSports',
    name: 'Bing Sports',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued Bing content app'
  },
  {
    packageName: 'Microsoft.Office.Lens',
    name: 'Office Lens',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Document scanner, retired by Microsoft'
  },
  {
    packageName: 'Microsoft.Wallet',
    name: 'Microsoft Wallet',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Discontinued payment service'
  },
  {
    packageName: 'Microsoft.Whiteboard',
    name: 'Microsoft Whiteboard',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Collaborative whiteboard, needs a work or school account'
  },
  {
    packageName: 'UserExperienceImprovementProgram',
    name: 'User Experience Improvement Program',
    publisher: 'Microsoft',
    category: 'microsoft',
    description: 'Telemetry component for the CEIP programme'
  },

  // Legacy Windows Phone communication apps
  {
    packageName: 'Microsoft.CommsPhone',
    name: 'Phone',
    publisher: 'Microsoft',
    category: 'communication',
    description: 'Legacy Windows Phone calling app'
  },
  {
    packageName: 'Microsoft.WindowsPhone',
    name: 'Phone Companion',
    publisher: 'Microsoft',
    category: 'communication',
    description: 'Legacy Windows Phone companion app'
  },
  {
    packageName: 'Microsoft.Messaging',
    name: 'Messaging',
    publisher: 'Microsoft',
    category: 'communication',
    description: 'Legacy SMS app for Windows Phone'
  },
  {
    packageName: 'Microsoft.GroupMe10',
    name: 'GroupMe',
    publisher: 'Microsoft',
    category: 'communication',
    description: 'Group chat app bundled with Windows'
  },

  // OEM and third-party bundles
  {
    packageName: 'Microsoft.MinecraftUWP',
    name: 'Minecraft for Windows',
    publisher: 'Microsoft',
    category: 'gaming',
    description: 'Preinstalled trial on many OEM machines'
  },
  {
    packageName: 'ACGMediaPlayer',
    name: 'ACG Media Player',
    publisher: 'ACG',
    category: 'media',
    description: 'Third-party media player bundled by OEMs'
  },
  {
    packageName: 'ActiproSoftwareLLC',
    name: 'Actipro Software',
    publisher: 'Actipro Software',
    category: 'utility',
    description: 'Developer control demo bundled by OEMs'
  },
  {
    packageName: 'DropboxOEM',
    name: 'Dropbox (OEM bundle)',
    publisher: 'Dropbox',
    category: 'oem',
    description: 'Preinstalled Dropbox promotion'
  },
  {
    packageName: 'EclipseManager',
    name: 'Eclipse Manager',
    publisher: 'Eclipse',
    category: 'utility',
    description: 'Third-party app bundled by OEMs'
  },
  {
    packageName: 'OneCalendar',
    name: 'OneCalendar',
    publisher: 'Nordic Software',
    category: 'utility',
    description: 'Third-party calendar bundled by OEMs'
  },
  {
    packageName: 'RandomSaladGamesLLC',
    name: 'Random Salad Games',
    publisher: 'Random Salad Games',
    category: 'gaming',
    description: 'Preinstalled casual games'
  },
  {
    packageName: 'Royal Revolt',
    name: 'Royal Revolt',
    publisher: 'Flaregames',
    category: 'gaming',
    description: 'Preinstalled game with in-app purchases'
  },
  {
    packageName: 'Speed Test',
    name: 'Speed Test',
    publisher: 'Ookla',
    category: 'utility',
    description: 'Preinstalled network speed test'
  },
  {
    packageName: 'Wunderlist',
    name: 'Wunderlist',
    publisher: 'Microsoft',
    category: 'utility',
    description: 'Discontinued task app, replaced by To Do'
  },
  {
    packageName: 'HiddenCityMysteryofShadows',
    name: 'Hidden City',
    publisher: 'G5 Entertainment',
    category: 'gaming',
    description: 'Preinstalled game with in-app purchases'
  },
  {
    packageName: 'Dolby',
    name: 'Dolby Access',
    publisher: 'Dolby',
    category: 'media',
    description: 'Dolby Atmos trial preinstalled by OEMs'
  },

  // Media extensions. These are codecs, not apps: removing them changes nothing
  // visible in the Start menu, and then photo thumbnails and video playback stop
  // working with no obvious cause. v1.0.1 put all six behind one switch.
  {
    packageName: 'Microsoft.HEIFImageExtension',
    name: 'HEIF Image Extension',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codec for .heic images',
    removalBreaks: 'Explorer photo thumbnails and opening iPhone .heic images'
  },
  {
    packageName: 'Microsoft.HEVCVideoExtension',
    name: 'HEVC Video Extension',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codec for H.265 video',
    removalBreaks: 'playback of H.265/HEVC video, including most phone recordings'
  },
  {
    packageName: 'Microsoft.VP9VideoExtensions',
    name: 'VP9 Video Extensions',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codec for VP9 video',
    removalBreaks: 'playback of VP9 video, used by YouTube and WebM files'
  },
  {
    packageName: 'Microsoft.RawImageExtension',
    name: 'Raw Image Extension',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codec for camera RAW files',
    removalBreaks: 'previewing camera RAW files in Explorer and Photos'
  },
  {
    packageName: 'Microsoft.WebpImageExtension',
    name: 'WebP Image Extension',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codec for .webp images',
    removalBreaks: 'opening .webp images, which most websites now serve'
  },
  {
    packageName: 'Microsoft.WebMediaExtensions',
    name: 'Web Media Extensions',
    publisher: 'Microsoft',
    category: 'media',
    description: 'Codecs for OGG and WebM',
    removalBreaks: 'playback of OGG and WebM media'
  }
]

export const APPX_TWEAKS: TweakDef[] = [
  {
    id: 'microsoftstore',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.microsoftstore.label',
    /**
     * Removing the Store is the one Appx removal that changes what the rest of
     * the app can do: no Store means no reinstalling any other Appx package, and
     * winget loses its `msstore` source. v1.0.1 put this in its "Extreme" preset.
     * It stays out of ours.
     */
    descriptionKey: 'tweaks.microsoftstore.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [{ kind: 'appx-remove', pattern: '*Microsoft.WindowsStore*' }]
  },
  {
    id: 'copilot',
    group: 'debloat',
    risk: 'medium',
    labelKey: 'tweaks.copilot.label',
    /**
     * Policy only — deliberately not the Appx removal v1.0.1 bundled in here.
     *
     * v1.0.1's `copilot` wrote nine policy values *and* ran
     * `Get-AppxPackage Microsoft.CoPilot | Remove-AppxPackage`, and then put that
     * combined tweak in its "Strict" preset. So choosing Strict uninstalled the
     * app irreversibly as a side effect of asking for Copilot to be turned off.
     *
     * The policy values are what actually disable Copilot — the button goes, the
     * runtime is blocked, the shell extension is blocked — and they revert
     * cleanly. Uninstalling the package is a separate decision, and it lives in
     * `aiappxpackages`, which is rated irreversible and kept out of the presets.
     */
    descriptionKey: 'tweaks.copilot.description',
    requiresAdmin: true,
    actions: [...REGISTRY_PARTIALS.copilot]
  },
  {
    id: 'aiappxpackages',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.aiappxpackages.label',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      { kind: 'appx-remove', pattern: 'Microsoft.CoPilot' },
      { kind: 'appx-deprovision', package: 'Microsoft.CoPilot' },
      // v1.0.1 removed each of these for all users *and* deprovisioned it, so a
      // new profile does not get it back. Both halves are kept.
      { kind: 'appx-remove', pattern: 'Microsoft.Windows.Ai.Copilot.Provider' },
      { kind: 'appx-deprovision', package: 'Microsoft.Windows.Ai.Copilot.Provider' },
      { kind: 'appx-remove', pattern: 'Microsoft.Copilot' },
      { kind: 'appx-deprovision', package: 'Microsoft.Copilot' },
      { kind: 'appx-remove', pattern: 'Microsoft.WindowsAiFoundation' },
      { kind: 'appx-deprovision', package: 'Microsoft.WindowsAiFoundation' },
      { kind: 'appx-remove', pattern: 'Microsoft.Windows.Recall' },
      { kind: 'appx-deprovision', package: 'Microsoft.Windows.Recall' }
    ]
  },
  {
    id: 'widgets',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.widgets.label',
    requiresAdmin: true,
    /**
     * Out of the presets because it uninstalls the WebExperience package. The
     * reversible way to get the same visible result — no Widgets button on the
     * taskbar — is `taskbarwidgets`, which is a single registry value and is what
     * v1.0.1's own presets actually used.
     */
    excludeFromPresets: true,
    actions: [
      ...REGISTRY_PARTIALS.widgets,
      { kind: 'appx-remove', pattern: '*WebExperience*' },
      {
        kind: 'appx-deprovision',
        package: 'MicrosoftWindows.Client.WebExperience_cw5n1h2txyewy'
      }
    ]
  },
  {
    id: 'xbox',
    group: 'debloat',
    risk: 'medium',
    labelKey: 'tweaks.xbox.label',
    /**
     * Not irreversible: v1.0.1 only deprovisions the Xbox packages and sets the
     * four services to manual — it never uninstalls anything, so the services can
     * go back to automatic and the apps stay installed for the current user.
     * Worth noting that this does stop Game Pass titles and Xbox sign-in working.
     */
    descriptionKey: 'tweaks.xbox.description',
    requiresAdmin: true,
    actions: [
      ...REGISTRY_PARTIALS.xbox,
      { kind: 'service-start', name: 'XblAuthManager', start: 3, running: false },
      { kind: 'service-start', name: 'XblGameSave', start: 3, running: false },
      { kind: 'service-start', name: 'XboxGipSvc', start: 3, running: false },
      { kind: 'service-start', name: 'XboxNetApiSvc', start: 3, running: false }
    ]
  },
  {
    id: 'onedrive',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.onedrive.label',
    /**
     * The riskiest tweak in the whole of v1.0.1. Its script robocopies
     * %USERPROFILE%\OneDrive over %USERPROFILE% with /mov — moving, not copying —
     * and then recursively force-deletes the OneDrive folder, with no check that
     * the robocopy succeeded and no check that files are downloaded rather than
     * cloud-only placeholders. On an account with online-only files that deletes
     * data the user still has, and it runs unattended from a checkbox.
     *
     * The migration is kept — moving the files out is the point of the tweak, or
     * they end up stranded in a folder nothing syncs — but it is guarded. The
     * `migrate-folder` action refuses to start if any file under the OneDrive
     * folder is a cloud-only placeholder, and refuses to delete the folder until
     * it has verified every file arrived. v1.0.1 checked neither.
     *
     * Order matters: the files move first, because uninstalling OneDrive while
     * placeholders exist is what makes them unrecoverable.
     */
    descriptionKey: 'tweaks.onedrive.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      {
        kind: 'migrate-folder',
        from: '%USERPROFILE%\\OneDrive',
        to: '%USERPROFILE%',
        requireNoCloudOnly: true,
        verifyBeforeDelete: true
      },
      {
        kind: 'run',
        command: '%SystemRoot%\\System32\\OneDriveSetup.exe',
        args: ['/uninstall'],
        timeoutMs: 180_000
      }
      // No task cleanup here on purpose: v1.0.1 matched `OneDrive*` under the
      // root task folder, and this catalogue has no name-filtered equivalent —
      // a `tasks-under` on `\` would disable every root task on the machine.
      // OneDriveSetup.exe unregisters its own tasks as part of /uninstall.
    ]
  },
  {
    id: 'edge',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.edge.label',
    /**
     * Uninstalls Edge through its own installer with `--force-uninstall`. Two
     * things v1.0.1 got wrong and the engine has to handle: its script indexes
     * `(Get-ChildItem …)[0]` without checking, so it throws an unhandled error
     * when the path is absent, and it creates a dummy MicrosoftEdge.exe under
     * SystemApps first — a trick to defeat Edge's own reinstall guard that leaves
     * a stray file behind whether the uninstall works or not.
     *
     * Edge is also what Windows falls back to for .pdf, .svg and every
     * ms-appx-web: link, so removing it leaves those with no handler until
     * another browser is installed and set as default.
     */
    descriptionKey: 'tweaks.edge.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      {
        kind: 'run',
        // Resolved by the engine against the installed Edge version folder; a
        // literal glob here is deliberate, there is one setup.exe per version.
        command: '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\*\\Installer\\setup.exe',
        args: ['--uninstall', '--system-level', '--force-uninstall'],
        timeoutMs: 300_000
      }
    ]
  }
]
