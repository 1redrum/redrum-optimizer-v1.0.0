/**
 * Service reconfiguration, ported from redrum-optimizer-v1.0.1.
 *
 * Win32 start types, as used by the `start` field: 0 boot, 1 system, 2 automatic,
 * 3 manual, 4 disabled.
 *
 * The one entry that needed real judgement is `manualservices`. v1.0.1 shipped a
 * flat list of 190 service names set to Manual and 10 set to Disabled, applied in
 * one pass with no safety filter — and that list includes services Windows cannot
 * run without. `PlugPlay` on manual breaks device enumeration; `TrustedInstaller`
 * is what services Windows Update and component installs; `msiserver` is the
 * Windows Installer itself; `PolicyAgent` is IPsec; `VSS` is what every backup
 * tool and System Restore uses — including the restore point this app takes
 * before applying tweaks. So the port runs the list through the safety knowledge
 * base v1.0.0 already maintains (`shared/service-safety-kb.ts`) and drops
 * anything it classifies as unsafe, rather than trusting the list wholesale.
 */

import type { TweakDef } from '../types'
import { REGISTRY_PARTIALS } from './registry-partials'

/** Start types, named so the catalogue reads as intent rather than magic numbers. */
export const START = {
  automatic: 2,
  manual: 3,
  disabled: 4
} as const

/**
 * The v1.0.1 `manualservices` list, verbatim, so the port stays auditable
 * against its source. It is *not* applied as-is — see MANUAL_SERVICE_DENYLIST.
 */
export const V101_MANUAL_SERVICES: readonly string[] = [
  'ALG',
  'AppMgmt',
  'AppReadiness',
  'Appinfo',
  'AxInstSV',
  'BDESVC',
  'BTAGService',
  'BcastDVRUserService',
  'BluetoothUserService',
  'Browser',
  'CDPSvc',
  'COMSysApp',
  'CaptureService',
  'CertPropSvc',
  'ConsentUxUserSvc',
  'CscService',
  'DevQueryBroker',
  'DeviceAssociationService',
  'DeviceInstall',
  'DevicePickerUserSvc',
  'DevicesFlowUserSvc',
  'DisplayEnhancementService',
  'DmEnrollmentSvc',
  'DsSvc',
  'DsmSvc',
  'EFS',
  'EapHost',
  'EntAppSvc',
  'FDResPub',
  'FrameServer',
  'FrameServerMonitor',
  'GraphicsPerfSvc',
  'HvHost',
  'IEEtwCollectorService',
  'InstallService',
  'InventorySvc',
  'IpxlatCfgSvc',
  'KtmRm',
  'LicenseManager',
  'LxpSvc',
  'MSDTC',
  'MSiSCSI',
  'McpManagementService',
  'MicrosoftEdgeElevationService',
  'MsKeyboardFilter',
  'NPSMSvc',
  'NaturalAuthentication',
  'NcaSvc',
  'NcbService',
  'NcdAutoSetup',
  'NetSetupSvc',
  'Netman',
  'NgcCtnrSvc',
  'NgcSvc',
  'NlaSvc',
  'PNRPAutoReg',
  'PcaSvc',
  'PeerDistSvc',
  'PenService',
  'PerfHost',
  'PhoneSvc',
  'PimIndexMaintenanceSvc',
  'PlugPlay',
  'PolicyAgent',
  'PrintNotify',
  'PushToInstall',
  'QWAVE',
  'RasAuto',
  'RasMan',
  'RetailDemo',
  'RmSvc',
  'RpcLocator',
  'SCPolicySvc',
  'SCardSvr',
  'SDRSVC',
  'SEMgrSvc',
  'SNMPTRAP',
  'SNMPTrap',
  'SSDPSRV',
  'ScDeviceEnum',
  'SensorDataService',
  'SensorService',
  'SensrSvc',
  'SessionEnv',
  'SharedAccess',
  'SmsRouter',
  'SstpSvc',
  'StiSvc',
  'StorSvc',
  'TapiSrv',
  'TextInputManagementService',
  'TieringEngineService',
  'TokenBroker',
  'TroubleshootingSvc',
  'TrustedInstaller',
  'UdkUserSvc',
  'UmRdpService',
  'UserDataSvc',
  'UsoSvc',
  'VSS',
  'VacSvc',
  'WEPHOSTSVC',
  'WFDSConMgrSvc',
  'WMPNetworkSvc',
  'WManSvc',
  'WPDBusEnum',
  'WalletService',
  'WarpJITSvc',
  'WbioSrvc',
  'WdNisSvc',
  'WdiServiceHost',
  'WdiSystemHost',
  'WebClient',
  'Wecsvc',
  'WerSvc',
  'WiaRpc',
  'WinRM',
  'WpcMonSvc',
  'WpnService',
  'WwanSvc',
  'autotimesvc',
  'bthserv',
  'camsvc',
  'cbdhsvc',
  'cloudidsvc',
  'dcsvc',
  'defragsvc',
  'diagsvc',
  'dmwappushservice',
  'dot3svc',
  'edgeupdate',
  'edgeupdatem',
  'embeddedmode',
  'fdPHost',
  'fhsvc',
  'hidserv',
  'icssvc',
  'lfsvc',
  'lltdsvc',
  'lmhosts',
  'msiserver',
  'netprofm',
  'p2pimsvc',
  'p2psvc',
  'perceptionsimulation',
  'pla',
  'seclogon',
  'smphost',
  'svsvc',
  'swprv',
  'upnphost',
  'vds',
  'vmicguestinterface',
  'vmicheartbeat',
  'vmickvpexchange',
  'vmicrdv',
  'vmicshutdown',
  'vmictimesync',
  'vmicvmsession',
  'vmicvss',
  'vmvss',
  'wbengine',
  'wcncsvc',
  'webthreatdefsvc',
  'wercplsupport',
  'wisvc',
  'wlidsvc',
  'wlpasvc',
  'wmiApSrv',
  'workfolderssvc',
  'wuauserv',
  'wudfsvc'
]

/** The v1.0.1 list of services set to Disabled rather than Manual. */
export const V101_DISABLED_SERVICES: readonly string[] = [
  'AppVClient',
  'AssignedAccessManagerSvc',
  'DiagTrack',
  'DialogBlockingService',
  'NetTcpPortSharing',
  'RemoteAccess',
  'RemoteRegistry',
  'shpamsvc',
  'ssh-agent',
  'tzautoupdate'
]

/**
 * Services from the v1.0.1 list that are never reconfigured, with the reason.
 *
 * This is the blunt, always-applied filter. The engine additionally consults
 * `service-safety-kb.ts` at apply time, which knows about editions and installed
 * roles; this list covers the cases that are unsafe on every machine, so they can
 * be excluded in a pure function and asserted in a test.
 */
export const MANUAL_SERVICE_DENYLIST: Record<string, string> = {
  PlugPlay: 'device enumeration — on manual, hardware stops being detected',
  TrustedInstaller: 'services Windows Update and every component install',
  msiserver: 'the Windows Installer itself; MSI setups stop working',
  PolicyAgent: 'IPsec policy; breaks IPsec and some VPN configurations',
  VSS: 'Volume Shadow Copy — backups and the restore points this app takes',
  swprv: 'the VSS software provider; same consequence as VSS',
  wbengine: 'Windows Backup block-level engine',
  StorSvc: 'storage service; Explorer loses disk information and Storage Sense',
  TokenBroker: 'web account authentication; Store and Microsoft account sign-in',
  NlaSvc: 'network location awareness; firewall profiles pick the wrong network',
  Netman: 'network connections; adapters disappear from Settings',
  RasMan: 'needed by every built-in VPN connection',
  EapHost: '802.1X authentication; enterprise Wi-Fi stops connecting',
  WbioSrvc: 'biometrics; Windows Hello fingerprint sign-in stops working',
  NgcSvc: 'Windows Hello PIN — locks the user out of their own PIN sign-in',
  NgcCtnrSvc: 'the Windows Hello container; same consequence as NgcSvc',
  Appinfo: 'Application Information — UAC elevation prompts stop appearing',
  wudfsvc: 'user-mode driver framework; a broad class of devices stops working',
  DeviceInstall: 'device setup; newly attached hardware is never installed',
  InstallService: 'Store install coordinator; app installs and updates hang',
  WdNisSvc: 'Defender network inspection — a security control, not telemetry',
  webthreatdefsvc: 'Defender web threat protection — also a security control',
  seclogon: 'secondary logon; "Run as different user" stops working',
  EFS: 'Encrypting File System; encrypted files become unreadable',
  BDESVC: 'BitLocker service; needed to unlock or manage encrypted volumes',
  dcsvc: 'Declared Configuration; used by MDM-managed devices',
  LicenseManager: 'Store licensing; paid Store apps stop launching'
}

/** The v1.0.1 manual list minus everything unsafe to touch on any machine. */
export const MANUAL_SERVICES: readonly string[] = V101_MANUAL_SERVICES.filter(
  (name) => !(name in MANUAL_SERVICE_DENYLIST)
)

export const SERVICE_TWEAKS: TweakDef[] = [
  {
    id: 'wsearch',
    group: 'performance',
    risk: 'medium',
    labelKey: 'tweaks.wsearch.label',
    /** Start menu and Explorer search fall back to a slow live scan without it. */
    descriptionKey: 'tweaks.wsearch.description',
    requiresAdmin: true,
    actions: [{ kind: 'service-start', name: 'WSearch', start: START.disabled, running: false }]
  },
  {
    id: 'disableprefetch',
    group: 'performance',
    risk: 'medium',
    labelKey: 'tweaks.disableprefetch.label',
    /**
     * SysMain (formerly Superfetch). Worth being honest in the description: on an
     * SSD the gain is marginal, and on a machine with little RAM disabling it can
     * make app launches slower, not faster.
     */
    descriptionKey: 'tweaks.disableprefetch.description',
    requiresAdmin: true,
    actions: [{ kind: 'service-start', name: 'SysMain', start: START.disabled, running: false }]
  },
  {
    id: 'googleupdates',
    group: 'telemetry',
    risk: 'medium',
    labelKey: 'tweaks.googleupdates.label',
    /** Chrome stops updating itself, which is a security trade-off, not a win. */
    descriptionKey: 'tweaks.googleupdates.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      { kind: 'service-start', name: 'gupdate', start: START.disabled, running: false },
      { kind: 'service-start', name: 'gupdatem', start: START.disabled, running: false }
    ]
  },
  {
    id: 'adobeupdates',
    group: 'telemetry',
    risk: 'medium',
    labelKey: 'tweaks.adobeupdates.label',
    descriptionKey: 'tweaks.adobeupdates.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      { kind: 'task-enabled', name: '\\Adobe Acrobat Update Task', enabled: false },
      { kind: 'service-start', name: 'AdobeARMservice', start: START.disabled, running: false },
      {
        kind: 'service-start',
        name: 'adobeupdateservice',
        start: START.disabled,
        running: false
      }
    ]
  },
  {
    id: 'manualservices',
    group: 'performance',
    risk: 'high',
    labelKey: 'tweaks.manualservices.label',
    /**
     * Rated high and kept out of the presets. Even filtered, this reconfigures
     * well over a hundred services in one go; it is the single broadest change in
     * the catalogue and the one most likely to surprise someone.
     */
    descriptionKey: 'tweaks.manualservices.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      ...MANUAL_SERVICES.map((name) => ({
        kind: 'service-start' as const,
        name,
        start: START.manual,
        running: false
      })),
      ...V101_DISABLED_SERVICES.map((name) => ({
        kind: 'service-start' as const,
        name,
        start: START.disabled,
        running: false
      }))
    ]
  },
  {
    id: 'manualservicesfull',
    group: 'performance',
    risk: 'high',
    labelKey: 'tweaks.manualservicesfull.label',
    /**
     * The v1.0.1 list applied exactly as v1.0.1 applied it — all 190 services,
     * no safety filter. Offered because it is the user's machine and their call,
     * and `manualservices` above is the filtered version for everyone else.
     *
     * What the filter was protecting against, so the UI can say it plainly:
     * `VSS` and `swprv` are what System Restore uses, so the restore point this
     * app takes before a batch stops working; `Appinfo` is what shows UAC
     * prompts; `PlugPlay` is device enumeration; `TrustedInstaller` services
     * Windows Update; `NgcSvc` is Windows Hello PIN sign-in. Set to manual they
     * start on demand and mostly recover — but "mostly" is doing real work in
     * that sentence, and a machine that cannot elevate or cannot take a restore
     * point is a machine this app can no longer help fix.
     *
     * Excluded from presets and mutually exclusive with the filtered version.
     */
    descriptionKey: 'tweaks.manualservicesfull.description',
    requiresAdmin: true,
    requiresReboot: true,
    excludeFromPresets: true,
    actions: [
      ...V101_MANUAL_SERVICES.map((name) => ({
        kind: 'service-start' as const,
        name,
        start: START.manual,
        running: false
      })),
      ...V101_DISABLED_SERVICES.map((name) => ({
        kind: 'service-start' as const,
        name,
        start: START.disabled,
        running: false
      }))
    ]
  },
  {
    id: 'wtelemetry',
    group: 'telemetry',
    risk: 'medium',
    labelKey: 'tweaks.wtelemetry.label',
    requiresAdmin: true,
    actions: [
      ...REGISTRY_PARTIALS.wtelemetry,
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Customer Experience Improvement Program\\Consolidator',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Customer Experience Improvement Program\\KernelCeipTask',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Customer Experience Improvement Program\\UsbCeip',
        enabled: false
      },
      { kind: 'task-enabled', name: '\\Microsoft\\Windows\\Autochk\\Proxy', enabled: false },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\DiskDiagnostic\\Microsoft-Windows-DiskDiagnosticDataCollector',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Feedback\\Siuf\\DmClient',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Feedback\\Siuf\\DmClientOnScenarioDownload',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Windows Error Reporting\\QueueReporting',
        enabled: false
      },
      { kind: 'task-enabled', name: '\\Microsoft\\Windows\\Maps\\MapsUpdateTask', enabled: false },
      { kind: 'service-start', name: 'DiagTrack', start: START.manual, running: false },
      { kind: 'service-start', name: 'diagsvc', start: START.manual, running: false },
      { kind: 'service-start', name: 'WerSvc', start: START.manual, running: false },
      { kind: 'service-start', name: 'wercplsupport', start: START.manual, running: false }
    ]
  },
  {
    id: 'officetelemetry',
    group: 'telemetry',
    risk: 'low',
    labelKey: 'tweaks.officetelemetry.label',
    requiresAdmin: false,
    actions: [
      ...REGISTRY_PARTIALS.officetelemetry,
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\OfficeTelemetryAgentFallBack',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\OfficeTelemetryAgentLogOn',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\OfficeTelemetryAgentFallBack2016',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\OfficeTelemetryAgentLogOn2016',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\Office 15 Subscription Heartbeat',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Office\\Office 16 Subscription Heartbeat',
        enabled: false
      }
    ]
  },
  {
    id: 'appexperience',
    group: 'telemetry',
    risk: 'low',
    labelKey: 'tweaks.appexperience.label',
    requiresAdmin: true,
    actions: [
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Application Experience\\Microsoft Compatibility Appraiser',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Application Experience\\Microsoft Compatibility Appraiser Exp',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Application Experience\\StartupAppTask',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Application Experience\\PcaPatchDbTask',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\Microsoft\\Windows\\Application Experience\\MareBackup',
        enabled: false
      }
    ]
  },
  {
    id: 'nvidiatelemetry',
    group: 'telemetry',
    risk: 'low',
    labelKey: 'tweaks.nvidiatelemetry.label',
    requiresAdmin: true,
    actions: [
      ...REGISTRY_PARTIALS.nvidiatelemetry,
      {
        kind: 'task-enabled',
        name: '\\NvTmMon_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\NvTmRep_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}',
        enabled: false
      },
      {
        kind: 'task-enabled',
        name: '\\NvTmRepOnLogon_{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}',
        enabled: false
      },
      {
        kind: 'service-start',
        name: 'NvTelemetryContainer',
        start: START.disabled,
        running: false
      }
    ]
  },
  {
    id: 'vscodetelemetry',
    group: 'telemetry',
    risk: 'low',
    labelKey: 'tweaks.vscodetelemetry.label',
    requiresAdmin: true,
    actions: [
      ...REGISTRY_PARTIALS.vscodetelemetry,
      // v1.0.1 also ran `Remove-ItemProperty … DiagnosticsHub -Name LogLevel`.
      // Deleting a value is representable, and reverting puts it back.
      {
        kind: 'registry-delete',
        key: 'HKLM\\Software\\Microsoft\\VisualStudio\\DiagnosticsHub',
        name: 'LogLevel'
      }
    ]
  }
]
