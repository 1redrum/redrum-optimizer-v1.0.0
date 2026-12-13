import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
const electronUpdater = vi.hoisted(() => ({
  autoDownload: false,
  autoInstallOnAppQuit: false,
  on: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn()
}))

vi.mock('electron', () => ({
  app: { isPackaged: true },
  BrowserWindow: {
    getAllWindows: () => [{ isDestroyed: () => false, webContents: { send } }]
  }
}))

vi.mock('electron-updater', () => ({ autoUpdater: electronUpdater }))

/**
 * REDRUM 1.0.0 is a single release with no update channel, so in-app updating
 * is switched off on purpose. The module keeps its exported functions, because
 * the IPC handlers and the settings consumers still import them, and each one
 * reports the feature as unavailable instead of doing nothing silently — a
 * silent no-op is indistinguishable from a check that found nothing.
 *
 * These tests pin that down, so nothing quietly starts reaching the network
 * again: the previous suite still described the electron-updater implementation
 * that was removed, and failed for the whole life of the branch.
 */
describe('the auto-updater is switched off', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('never touches electron-updater, whichever entry point is called', async () => {
    const updater = await import('./auto-updater')
    updater.initAutoUpdater()
    updater.initAutoUpdater({ daemon: true })
    updater.updateCheckInterval(6)
    updater.setAutoDownload(true)
    await updater.checkForUpdates()
    await updater.downloadUpdate()
    updater.installUpdate()

    expect(electronUpdater.checkForUpdates).not.toHaveBeenCalled()
    expect(electronUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(electronUpdater.quitAndInstall).not.toHaveBeenCalled()
    expect(electronUpdater.on).not.toHaveBeenCalled()
  })

  it('tells every open window why, rather than failing silently', async () => {
    const updater = await import('./auto-updater')

    for (const run of [
      () => updater.checkForUpdates(),
      () => updater.downloadUpdate(),
      async () => updater.installUpdate()
    ]) {
      send.mockClear()
      await run()
      expect(send).toHaveBeenCalledTimes(1)
      const [channel, status] = send.mock.calls[0]
      expect(channel).toBe('updater:status')
      expect(status.state).toBe('error')
      expect(status.error).toBeTruthy()
    }
  })

  it('starts idle and remembers the last status it broadcast', async () => {
    const updater = await import('./auto-updater')
    expect(updater.getUpdateStatus()).toEqual({ state: 'idle' })

    await updater.checkForUpdates()
    expect(updater.getUpdateStatus().state).toBe('error')
  })

  it('schedules no timer, so a long-running session never wakes up to check', async () => {
    vi.useFakeTimers()
    try {
      const updater = await import('./auto-updater')
      updater.initAutoUpdater()
      updater.updateCheckInterval(1)
      expect(vi.getTimerCount()).toBe(0)

      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
      expect(electronUpdater.checkForUpdates).not.toHaveBeenCalled()
      expect(send).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
