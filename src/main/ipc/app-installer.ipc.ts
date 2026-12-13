import { ipcMain } from 'electron'
import { IPC } from '../../shared/channels'
import {
  detectInstallManagers,
  installApps,
  resolveInstallPlan,
  type InstallPlan,
  type ManagerPreference
} from '../services/app-installer'
import { trackMainWork } from '../services/main-work'
import type { WindowGetter } from './index'
import type { InstallManagerAvailability, InstallProgress, InstallResult } from '../../shared/types'

/** The whole catalogue is 350 ids; anything far past that is not a user action. */
const MAX_REQUESTED_APPS = 400

/** Keep a hostile renderer from widening the preference into something else. */
function safePreference(value: unknown): ManagerPreference {
  return value === 'winget' || value === 'choco' ? value : 'auto'
}

/**
 * Catalogue ids only. The renderer sends ids, never package names or commands:
 * the main process looks the package up itself, so nothing the renderer says
 * can reach a command line unchanged.
 */
function safeAppIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length < 200)
    .slice(0, MAX_REQUESTED_APPS)
}

export function registerAppInstallerIpc(getWindow: WindowGetter): void {
  const sendProgress = (data: InstallProgress): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(IPC.APP_INSTALL_PROGRESS, data)
  }

  ipcMain.handle(IPC.APP_INSTALL_MANAGERS, async (): Promise<InstallManagerAvailability> => {
    return detectInstallManagers()
  })

  // Planning is its own call so the page can show what will happen — which
  // manager each app goes through, and which cannot be installed at all —
  // before the user commits to a batch that takes minutes.
  ipcMain.handle(
    IPC.APP_INSTALL_PLAN,
    async (_event, appIds: unknown, preference: unknown): Promise<InstallPlan> => {
      const ids = safeAppIds(appIds)
      if (ids.length === 0) return { items: [], skipped: [] }
      const available = await detectInstallManagers()
      return resolveInstallPlan(ids, safePreference(preference), available)
    }
  )

  ipcMain.handle(
    IPC.APP_INSTALL_RUN,
    async (_event, appIds: unknown, preference: unknown): Promise<InstallResult> => {
      const ids = safeAppIds(appIds)
      if (ids.length === 0) return { succeeded: 0, failed: 0, errors: [] }

      const available = await detectInstallManagers()
      const { items, skipped } = resolveInstallPlan(ids, safePreference(preference), available)

      const result = await trackMainWork(installApps(items, sendProgress))

      // A skipped app is a failure from the user's side — they asked for it and
      // it is not installed — so it is counted and named rather than dropped.
      return {
        succeeded: result.succeeded,
        failed: result.failed + skipped.length,
        errors: [
          ...result.errors,
          ...skipped.map((s) => ({
            appId: s.appId,
            name: s.name,
            reason: s.reason
          }))
        ]
      }
    }
  )
}
