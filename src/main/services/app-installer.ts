/**
 * App installer: installs catalogue apps through winget or Chocolatey.
 *
 * The updater next door already knows how to drive both tools, so this file
 * borrows its process plumbing (`resolveWinget`, `cleanOutput`, the id
 * patterns) rather than growing a second copy. What it does not borrow is the
 * upgrade pipeline: installing is a different job from upgrading, with its own
 * exit codes — "already installed" is a success here and a failure there — so
 * the decision tables below are the installer's own.
 *
 * Planning is separated from running on purpose. `resolveInstallPlan` is pure:
 * it turns a list of catalogue ids into the exact commands that will run, or
 * says why an app cannot be installed, without touching the machine. That is
 * what the tests exercise, and what lets the UI tell the user up front that an
 * app is winget-only before they press the button.
 */

import { execFile } from 'child_process'
import { promisify } from 'util'
import type {
  InstallManager,
  InstallManagerAvailability,
  InstallProgress,
  InstallRequestItem,
  InstallResult,
  SkippedInstall
} from '../../shared/types'
import { APP_CATALOG, type CatalogApp } from '../../shared/tweaks/apps-catalog'
import { cleanOutput, isValidAppIdForSource, resolveWinget } from './software-updater'
import { isAdmin } from './elevation'
import { psUtf8 } from './exec-utf8'

const execFileAsync = promisify(execFile)

/** Catalogue lookup, built once: 350 entries scanned per app adds up fast. */
const CATALOG_BY_ID = new Map<string, CatalogApp>(APP_CATALOG.map((app) => [app.id, app]))

/** An install can pull a large installer over the network; be generous. */
const INSTALL_TIMEOUT = 15 * 60 * 1000
const ELEVATED_INSTALL_TIMEOUT = 10 * 60 * 1000
const MAX_BUFFER = 10 * 1024 * 1024

// ─── Planning (pure) ────────────────────────────────────────

/**
 * The manager to try first. `auto` is what the UI sends unless the user picks
 * one: it prefers winget, because it is present on every supported Windows
 * build while Chocolatey has to be installed, and falls back per app.
 */
export type ManagerPreference = InstallManager | 'auto'

export interface InstallPlan {
  items: InstallRequestItem[]
  skipped: SkippedInstall[]
}

/** The manager order to try for one app, given what the user asked for. */
function managerOrder(preference: ManagerPreference): InstallManager[] {
  if (preference === 'winget') return ['winget']
  if (preference === 'choco') return ['choco']
  return ['winget', 'choco']
}

/** The package id this app carries for a manager, if it has one. */
function packageIdFor(app: CatalogApp, manager: InstallManager): string | undefined {
  return manager === 'winget' ? app.winget : app.choco
}

/**
 * Turn catalogue ids into the commands that will run.
 *
 * `available` is what `detectInstallManagers` found. An app is skipped rather
 * than attempted when the catalogue has no id for any usable manager — the
 * v1.0.1 catalogue leaves one side blank wherever the app is not published
 * there, and a blank id would otherwise reach the command line as an empty
 * argument.
 *
 * The order of `appIds` is preserved, so the progress line follows the order
 * the user sees on screen.
 */
export function resolveInstallPlan(
  appIds: string[],
  preference: ManagerPreference,
  available: InstallManagerAvailability
): InstallPlan {
  const items: InstallRequestItem[] = []
  const skipped: SkippedInstall[] = []
  const seen = new Set<string>()

  for (const appId of appIds) {
    if (seen.has(appId)) continue
    seen.add(appId)

    const app = CATALOG_BY_ID.get(appId)
    if (!app) {
      skipped.push({ appId, name: appId, reason: 'unknown-app' })
      continue
    }

    const order = managerOrder(preference)
    // Separate "the catalogue has no id for this manager" from "the manager
    // isn't installed": the first is permanent and the second the user can fix,
    // so the UI says different things about them.
    let sawPackage = false
    let chosen: { manager: InstallManager; packageId: string } | null = null
    let invalid = false

    for (const manager of order) {
      const packageId = packageIdFor(app, manager)
      if (!packageId) continue
      sawPackage = true
      if (!available[manager]) continue
      if (!isValidAppIdForSource(packageId, manager)) {
        invalid = true
        continue
      }
      chosen = { manager, packageId }
      break
    }

    if (chosen) {
      items.push({ appId: app.id, name: app.name, ...chosen })
    } else if (invalid) {
      skipped.push({ appId: app.id, name: app.name, reason: 'invalid-package-id' })
    } else if (sawPackage) {
      skipped.push({ appId: app.id, name: app.name, reason: 'manager-unavailable' })
    } else {
      skipped.push({ appId: app.id, name: app.name, reason: 'no-package' })
    }
  }

  return { items, skipped }
}

/**
 * The same install by hand. Shown when REDRUM has run out of things to try, so
 * the user can see the output the silent install never printed.
 */
export function installRemedies(manager: InstallManager, packageId: string): string[] {
  // A rejected id must never become a command the user is invited to paste.
  if (!isValidAppIdForSource(packageId, manager)) return []
  return manager === 'winget'
    ? [`winget install --id "${packageId}" --exact`]
    : [`choco install ${packageId} -y`]
}

// ─── winget ─────────────────────────────────────────────────

/**
 * Exit codes that mean the machine ended up in the state we asked for, even
 * though winget did not return 0. "Already installed" belongs here: the user
 * asked for the app to be present, and it is.
 */
const WINGET_INSTALL_OK_CODES = new Set([
  0x8a150061, // APPINSTALLER_CLI_ERROR_PACKAGE_ALREADY_INSTALLED
  0x8a150109, // APPINSTALLER_CLI_ERROR_INSTALL_REBOOT_REQUIRED_TO_FINISH
  0x8a15010b // APPINSTALLER_CLI_ERROR_INSTALL_REBOOT_INITIATED
])

/** Codes whose cause a retry cannot change, with what to tell the user. */
const WINGET_INSTALL_FAILURES = new Map<number, string>([
  [0x8a150014, 'Package not found in the winget sources'],
  [0x8a150044, 'The installer failed its integrity check'],
  [0x8a150045, 'Download failed'],
  [0x8a15010e, 'This package is blocked by policy on this machine']
])

const WINGET_REQUIRES_ADMIN = 0x8a150019 // APPINSTALLER_CLI_ERROR_COMMAND_REQUIRES_ADMIN

/** Exported for tests: is this exit code the end state the user asked for? */
export function isWingetInstallOk(code: unknown): boolean {
  if (typeof code !== 'number') return false
  const unsigned = code >>> 0
  return unsigned === 0 || WINGET_INSTALL_OK_CODES.has(unsigned)
}

/** Exported for tests: can a retry plausibly change this outcome? */
export function isFinalWingetInstallFailure(code: unknown): boolean {
  return typeof code === 'number' && WINGET_INSTALL_FAILURES.has(code >>> 0)
}

/** Exported for tests: the message to show for a failed install. */
export function describeWingetInstallFailure(code: unknown, output: string): string {
  if (typeof code === 'number') {
    const known = WINGET_INSTALL_FAILURES.get(code >>> 0)
    if (known) return known
  }
  return lastMeaningfulLine(output, 'Install failed')
}

function wingetInstallArgs(packageId: string, extra: string[] = []): string[] {
  return [
    'install',
    '--id',
    packageId,
    '--exact',
    '--silent',
    '--accept-package-agreements',
    '--accept-source-agreements',
    '--disable-interactivity',
    ...extra
  ]
}

interface Attempt {
  success: boolean
  code?: number
  output: string
}

async function attemptWingetInstall(packageId: string, extra: string[] = []): Promise<Attempt> {
  const winget = await resolveWinget()
  if (!winget) return { success: false, output: 'winget is not installed' }

  try {
    const { stdout } = await execFileAsync(winget, wingetInstallArgs(packageId, extra), {
      timeout: INSTALL_TIMEOUT,
      maxBuffer: MAX_BUFFER,
      windowsHide: true
    })
    return { success: true, code: 0, output: stdout }
  } catch (err: any) {
    const code = typeof err?.code === 'number' ? err.code : undefined
    const output = err?.stdout || err?.stderr || err?.message || ''
    return { success: isWingetInstallOk(code), code, output }
  }
}

/**
 * Re-run the install through UAC. We cannot read the elevated process's
 * stdout, so success is its exit code — which is why the codes above are
 * checked rather than the output text.
 */
async function attemptElevatedWingetInstall(packageId: string): Promise<Attempt> {
  const winget = await resolveWinget()
  if (!winget) return { success: false, output: 'winget is not installed' }

  const args = wingetInstallArgs(packageId).join(' ').replace(/'/g, "''")
  const exe = winget.replace(/'/g, "''")
  try {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        psUtf8(
          `$p = Start-Process '${exe}' -ArgumentList '${args}' -Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode`
        )
      ],
      { timeout: ELEVATED_INSTALL_TIMEOUT, maxBuffer: MAX_BUFFER, windowsHide: true }
    )
    return { success: true, code: 0, output: '' }
  } catch (err: any) {
    const code = typeof err?.code === 'number' ? err.code : undefined
    return {
      success: isWingetInstallOk(code),
      code,
      // A denied UAC prompt lands here; say so rather than leaking a PowerShell error.
      output: err?.stdout || err?.message || 'Elevated install failed'
    }
  }
}

async function installOneWinget(
  packageId: string,
  alreadyAdmin: boolean
): Promise<{ success: boolean; error?: string; suggestedCommands?: string[] }> {
  const first = await attemptWingetInstall(packageId)
  if (first.success) return { success: true }

  if (isFinalWingetInstallFailure(first.code)) {
    return {
      success: false,
      error: describeWingetInstallFailure(first.code, first.output),
      suggestedCommands: installRemedies('winget', packageId)
    }
  }

  if (!alreadyAdmin && (first.code === undefined || first.code >>> 0 === WINGET_REQUIRES_ADMIN)) {
    const elevated = await attemptElevatedWingetInstall(packageId)
    if (elevated.success) return { success: true }
  }

  // Report the first attempt: the retry's output is the less specific of the two.
  return {
    success: false,
    error: describeWingetInstallFailure(first.code, first.output),
    suggestedCommands: installRemedies('winget', packageId)
  }
}

// ─── Chocolatey ─────────────────────────────────────────────

/**
 * choco reports through its output, not its exit code, so success is read
 * from the text. Lower-cased before matching.
 */
const CHOCO_INSTALL_SUCCESS_PATTERNS = [
  'was successful',
  'has been installed',
  'already installed',
  'chocolatey installed 1/1'
]

/**
 * Lines that mean the install did not happen, checked before the success
 * patterns because choco prints both on a partial run. Deliberately narrow:
 * a bare "failures" would match choco's own "0 failures" summary line and turn
 * every success into a failure.
 */
const CHOCO_INSTALL_FAILURE_PATTERNS = [
  'chocolatey installed 0/1',
  'not installed. the package was not found',
  'installation failed',
  'was not successful'
]

const CHOCO_ELEVATION_HINTS = [
  'access is denied',
  'access to the path',
  'administrator',
  'elevated permissions',
  'run as admin'
]

/** Exported for tests: did this choco output report a successful install? */
export function chocoInstallSucceeded(output: string): boolean {
  const lower = cleanOutput(output).toLowerCase()
  if (CHOCO_INSTALL_FAILURE_PATTERNS.some((p) => lower.includes(p))) return false
  return CHOCO_INSTALL_SUCCESS_PATTERNS.some((p) => lower.includes(p))
}

async function attemptChocoInstall(packageId: string, extra: string[] = []): Promise<Attempt> {
  try {
    // No --limit-output: the verbose text is the only success signal choco gives.
    const { stdout } = await execFileAsync('choco', ['install', packageId, '-y', ...extra], {
      timeout: INSTALL_TIMEOUT,
      maxBuffer: MAX_BUFFER,
      windowsHide: true
    })
    return { success: chocoInstallSucceeded(stdout), output: stdout }
  } catch (err: any) {
    const output = err?.stdout || err?.stderr || err?.message || ''
    return { success: chocoInstallSucceeded(output), output }
  }
}

async function attemptElevatedChocoInstall(packageId: string): Promise<Attempt> {
  const args = ['install', packageId, '-y'].join(' ').replace(/'/g, "''")
  try {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        psUtf8(
          `$p = Start-Process choco -ArgumentList '${args}' -Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode`
        )
      ],
      { timeout: ELEVATED_INSTALL_TIMEOUT, maxBuffer: MAX_BUFFER, windowsHide: true }
    )
    return { success: true, output: '' }
  } catch (err: any) {
    return { success: false, output: err?.message || 'Elevated install failed' }
  }
}

async function installOneChoco(
  packageId: string,
  alreadyAdmin: boolean
): Promise<{ success: boolean; error?: string; suggestedCommands?: string[] }> {
  let result = await attemptChocoInstall(packageId)

  if (!result.success && !alreadyAdmin) {
    const lower = cleanOutput(result.output).toLowerCase()
    if (CHOCO_ELEVATION_HINTS.some((h) => lower.includes(h))) {
      result = await attemptElevatedChocoInstall(packageId)
    }
  }

  if (result.success) return { success: true }

  return {
    success: false,
    error: lastMeaningfulLine(result.output, 'Install failed'),
    suggestedCommands: installRemedies('choco', packageId)
  }
}

// ─── Shared helpers ─────────────────────────────────────────

/**
 * The last line of output that says something. Installers end with blank
 * lines and progress bars often enough that the raw last line is usually
 * noise, and a wall of text is no use in a toast.
 */
export function lastMeaningfulLine(output: string, fallback: string): string {
  const line = cleanOutput(output)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .pop()
  if (!line) return fallback
  return line.length > 200 ? line.slice(0, 200) + '…' : line
}

// ─── Detection ──────────────────────────────────────────────

/**
 * Which managers this machine can install with. Both probes run together and
 * neither throws: a missing manager is an answer, not an error.
 */
export async function detectInstallManagers(): Promise<InstallManagerAvailability> {
  if (process.platform !== 'win32') return { winget: false, choco: false }

  const [winget, choco] = await Promise.all([
    resolveWinget()
      .then((exe) => exe !== null)
      .catch(() => false),
    execFileAsync('choco', ['--version'], {
      timeout: 30_000,
      maxBuffer: MAX_BUFFER,
      windowsHide: true
    })
      .then(() => true)
      .catch(() => false)
  ])

  return { winget, choco }
}

// ─── Running ────────────────────────────────────────────────

/**
 * Install each planned app in turn, reporting progress across the batch.
 *
 * Serial on purpose: both managers take a machine-wide installer lock, so two
 * at once would queue inside the tool anyway — and would make the progress
 * line lie about which app is running.
 */
export async function installApps(
  items: InstallRequestItem[],
  onProgress: (progress: InstallProgress) => void
): Promise<InstallResult> {
  const total = items.length
  const alreadyAdmin = isAdmin()
  let completed = 0
  let succeeded = 0
  let failed = 0
  const errors: InstallResult['errors'] = []

  for (const item of items) {
    completed++
    onProgress({
      current: completed,
      total,
      currentApp: item.name,
      percent: Math.round(((completed - 1) / total) * 100),
      status: 'in-progress'
    })

    const result =
      item.manager === 'winget'
        ? await installOneWinget(item.packageId, alreadyAdmin)
        : await installOneChoco(item.packageId, alreadyAdmin)

    if (result.success) {
      succeeded++
    } else {
      failed++
      errors.push({
        appId: item.appId,
        name: item.name,
        reason: result.error || 'Install failed',
        ...(result.suggestedCommands?.length ? { suggestedCommands: result.suggestedCommands } : {})
      })
    }

    onProgress({
      current: completed,
      total,
      currentApp: item.name,
      percent: Math.round((completed / total) * 100),
      status: result.success ? 'done' : 'failed'
    })
  }

  return { succeeded, failed, errors }
}
