/**
 * Optional Windows features, ported from redrum-optimizer-v1.0.1.
 *
 * v1.0.1 used two different mechanisms for the same job — `dism /online
 * /Disable-Feature` for Internet Explorer and Fax, `Disable-WindowsOptionalFeature`
 * for Hyper-V and Media Player — and swallowed every failure into a "Feature not
 * found" message, so a feature that failed to disable for any other reason (in
 * use, pending reboot, access denied) looked identical to one that was already
 * absent. The `windows-feature` action uses one mechanism and lets the engine
 * tell "absent" apart from "failed", which is the difference between an honest
 * "not applicable on this edition" and a silent no-op.
 *
 * Every one of these needs a restart to finish, which v1.0.1 suppressed with
 * `-NoRestart` and then never mentioned.
 */

import type { TweakDef } from '../types'
import { REGISTRY_PARTIALS } from './registry-partials'

export const FEATURE_TWEAKS: TweakDef[] = [
  {
    id: 'hyperv',
    group: 'debloat',
    risk: 'high',
    labelKey: 'tweaks.hyperv.label',
    /**
     * Disabling Hyper-V breaks WSL2, Docker Desktop, Windows Sandbox, WSA and
     * Credential Guard, none of which v1.0.1 warned about. High risk and out of
     * the presets: a developer who runs a preset should not lose their containers.
     */
    descriptionKey: 'tweaks.hyperv.description',
    requiresAdmin: true,
    requiresReboot: true,
    excludeFromPresets: true,
    actions: [{ kind: 'windows-feature', name: 'Microsoft-Hyper-V-All', enabled: false }]
  },
  {
    id: 'mediaplayer',
    group: 'debloat',
    risk: 'medium',
    labelKey: 'tweaks.mediaplayer.label',
    requiresAdmin: true,
    requiresReboot: true,
    actions: [{ kind: 'windows-feature', name: 'WindowsMediaPlayer', enabled: false }]
  },
  {
    id: 'iexplorer',
    group: 'debloat',
    risk: 'medium',
    labelKey: 'tweaks.iexplorer.label',
    requiresAdmin: true,
    requiresReboot: true,
    actions: [{ kind: 'windows-feature', name: 'Internet-Explorer-Optional-amd64', enabled: false }]
  },
  {
    id: 'faxscan',
    group: 'debloat',
    risk: 'low',
    labelKey: 'tweaks.faxscan.label',
    requiresAdmin: true,
    requiresReboot: true,
    actions: [{ kind: 'windows-feature', name: 'FaxServicesClientPackage', enabled: false }]
  },
  {
    id: 'recall',
    group: 'debloat',
    risk: 'medium',
    labelKey: 'tweaks.recall.label',
    descriptionKey: 'tweaks.recall.description',
    requiresAdmin: true,
    requiresReboot: true,
    actions: [
      // Order matters: the policy values are what stop Recall coming back when
      // Windows Update re-offers the feature, so they are written even if the
      // feature itself is already absent.
      ...REGISTRY_PARTIALS.recall,
      { kind: 'windows-feature', name: 'Recall', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\WindowsAI\\', enabled: false },
      { kind: 'tasks-under', path: '\\Microsoft\\Windows\\Recall\\', enabled: false }
    ]
  },
  {
    id: 'aifiles',
    group: 'debloat',
    risk: 'irreversible',
    labelKey: 'tweaks.aifiles.label',
    /**
     * Deletes the Copilot and Windows AI payloads off disk. Kept out of the
     * presets and rated irreversible: the folders live under WindowsApps and
     * SystemApps, there is no way back short of a Windows repair install, and
     * disabling the features (`recall`, `copilot`, `hideai`) achieves the
     * user-visible result without touching protected system directories.
     */
    descriptionKey: 'tweaks.aifiles.description',
    requiresAdmin: true,
    excludeFromPresets: true,
    actions: [
      { kind: 'delete-path', path: '%ProgramFiles%\\WindowsApps\\Microsoft.Copilot*' },
      { kind: 'delete-path', path: '%ProgramFiles%\\WindowsApps\\Microsoft.Windows.Ai*' },
      { kind: 'delete-path', path: '%LocalAppData%\\Packages\\Microsoft.Copilot*' },
      { kind: 'delete-path', path: '%LocalAppData%\\Packages\\Microsoft.Windows.Ai*' },
      { kind: 'delete-path', path: '%SystemRoot%\\SystemApps\\Microsoft.Windows.Copilot*' }
    ]
  }
]
