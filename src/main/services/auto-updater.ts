/**
 * REDRUM Optimizer 1.0.0 — Nyde
 * In-app application updates are intentionally disabled for this release.
 *
 * Keep the public functions so existing IPC handlers and settings consumers
 * continue to compile. No update checks, downloads, installations or timers
 * are scheduled by this module.
 */
import { BrowserWindow } from 'electron'
import { IPC } from '../../shared/channels'
import type { UpdateStatus } from '../../shared/types'

const DISABLED_MESSAGE = 'Las actualizaciones de REDRUM Optimizer están deshabilitadas.'
let status: UpdateStatus = { state: 'idle' }

function broadcast(nextStatus: UpdateStatus): void {
  status = nextStatus
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.webContents.send(IPC.UPDATER_STATUS, nextStatus)
    } catch {
      // A renderer may have closed while the event was being dispatched.
    }
  }
}

interface InitOptions {
  daemon?: boolean
}

export function initAutoUpdater(_opts: InitOptions = {}): void {
  // Intentionally disabled, including daemon mode.
}

export function updateCheckInterval(_hours: number): void {
  // Intentionally disabled: never schedule automatic checks.
}

export function checkForUpdates(): Promise<void> {
  broadcast({ state: 'error', error: DISABLED_MESSAGE })
  return Promise.resolve()
}

export function downloadUpdate(): Promise<void> {
  broadcast({ state: 'error', error: DISABLED_MESSAGE })
  return Promise.resolve()
}

export function installUpdate(): void {
  broadcast({ state: 'error', error: DISABLED_MESSAGE })
}

export function getUpdateStatus(): UpdateStatus {
  return status
}

export function setAutoDownload(_enabled: boolean): void {
  // Intentionally disabled.
}
