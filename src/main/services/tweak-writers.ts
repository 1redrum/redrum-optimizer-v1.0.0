/**
 * The five action kinds that need more than a registry write.
 *
 * Each one is where redrum-optimizer-v1.0.1 did something that worked on the
 * author's machine and quietly failed or destroyed data elsewhere, so each has a
 * guard the original lacked. The decision logic — pattern validation, hosts-file
 * block editing, placeholder detection — is a pure function tested on its own;
 * only the exported `write*` functions touch the machine.
 */

import { readFile, writeFile, readdir, stat, rename, rm, mkdir } from 'fs/promises'
import { join, dirname, basename } from 'path'
import { execTracked, psUtf8 } from './exec-utf8'

// ─── Appx ─────────────────────────────────────────────────────────────────────

/**
 * Appx package patterns the engine will act on.
 *
 * `*` is allowed because the catalogue genuinely needs it — v1.0.1 matched
 * `*Microsoft.WindowsStore*` and `*WebExperience*` — but nothing else is. A
 * quote, `$`, `;` or a backtick would end the PowerShell string and run as code,
 * and this value is interpolated into a script.
 */
const APPX_PATTERN = /^[A-Za-z0-9._*-]{1,128}$/

export function isSafeAppxPattern(pattern: string): boolean {
  return APPX_PATTERN.test(pattern)
}

/**
 * Uninstalls every package matching `pattern`, for every user.
 *
 * v1.0.1 ran `Get-AppxPackage "*X*" | Remove-AppxPackage` — current user only,
 * and with no `-AllUsers`, so the app came back for any other account on the
 * machine and for every newly created profile. Deprovisioning (the separate
 * `writeAppxDeprovision`) is what stops it returning for new profiles.
 *
 * Returns the names actually removed, so an outcome can say "nothing matched"
 * rather than reporting success for a package that was never installed.
 */
export async function writeAppxRemove(pattern: string): Promise<string[]> {
  if (!isSafeAppxPattern(pattern)) {
    throw new Error(`Refusing an unsafe Appx pattern: ${pattern}`)
  }
  const script =
    `$found = Get-AppxPackage -AllUsers -Name '${pattern}' -ErrorAction SilentlyContinue; ` +
    'if (-not $found) { ConvertTo-Json @() -Compress; exit 0 }; ' +
    '$removed = @(); ' +
    'foreach ($pkg in $found) { ' +
    '  try { Remove-AppxPackage -Package $pkg.PackageFullName -AllUsers -ErrorAction Stop; $removed += $pkg.Name } ' +
    '  catch { } ' +
    '}; ' +
    'ConvertTo-Json @($removed) -Compress'
  const { stdout } = await execTracked(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', psUtf8(script)],
    { timeout: 180_000, windowsHide: true }
  )
  return parseJsonStringArray(stdout)
}

/**
 * Marks a provisioned package so Windows stops installing it into new profiles.
 *
 * Separate from removal on purpose: removal without this is why debloating
 * "comes back" after a Windows update creates a fresh profile.
 */
export async function writeAppxDeprovision(packageName: string): Promise<void> {
  if (!isSafeAppxPattern(packageName)) {
    throw new Error(`Refusing an unsafe Appx package name: ${packageName}`)
  }
  const script =
    `Get-AppxProvisionedPackage -Online | Where-Object { $_.DisplayName -like '${packageName}' } | ` +
    'ForEach-Object { Remove-AppxProvisionedPackage -Online -PackageName $_.PackageName -ErrorAction SilentlyContinue } | ' +
    'Out-Null'
  await execTracked('powershell', ['-NoProfile', '-NonInteractive', '-Command', psUtf8(script)], {
    timeout: 120_000,
    windowsHide: true
  })
}

/** `ConvertTo-Json` emits a bare string for a one-element array. */
export function parseJsonStringArray(stdout: string): string[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed: unknown = JSON.parse(trimmed)
  if (typeof parsed === 'string') return [parsed]
  if (!Array.isArray(parsed)) return []
  return parsed.filter((v): v is string => typeof v === 'string')
}

// ─── DNS ──────────────────────────────────────────────────────────────────────

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const IPV6 = /^[0-9A-Fa-f:]{2,45}$/

export function isSafeDnsServer(address: string, family: 'ipv4' | 'ipv6'): boolean {
  return family === 'ipv4' ? IPV4.test(address) : IPV6.test(address)
}

/**
 * Points every physical, connected adapter at the given resolvers.
 *
 * This is the writer that fixes v1.0.1's most invisible bug. Its DNS tweaks ran
 * `netsh interface ip set dns name="Ethernet" …` — the adapter name hardcoded —
 * so on any machine connected over Wi-Fi the tweak reported success and changed
 * nothing at all. It also only ever set IPv4, leaving the IPv6 resolvers in
 * place to be preferred on a dual-stack network, which defeats the point of
 * choosing a DNS provider.
 *
 * Empty lists hand the adapter back to DHCP.
 *
 * Only physical adapters are touched: a VPN, Hyper-V switch or loopback adapter
 * has its own resolvers for a reason, and overwriting them breaks split-tunnel
 * DNS and internal name resolution.
 */
export async function writeDnsServers(ipv4: string[], ipv6: string[]): Promise<string[]> {
  for (const address of ipv4) {
    if (!isSafeDnsServer(address, 'ipv4')) throw new Error(`Invalid IPv4 resolver: ${address}`)
  }
  for (const address of ipv6) {
    if (!isSafeDnsServer(address, 'ipv6')) throw new Error(`Invalid IPv6 resolver: ${address}`)
  }
  const all = [...ipv4, ...ipv6]
  const addresses = all.map((a) => `'${a}'`).join(',')
  const script =
    "$adapters = Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' }; " +
    'if (-not $adapters) { ConvertTo-Json @() -Compress; exit 0 }; ' +
    '$touched = @(); ' +
    'foreach ($adapter in $adapters) { ' +
    '  try { ' +
    (all.length
      ? `    Set-DnsClientServerAddress -InterfaceIndex $adapter.ifIndex -ServerAddresses @(${addresses}) -ErrorAction Stop; `
      : '    Set-DnsClientServerAddress -InterfaceIndex $adapter.ifIndex -ResetServerAddresses -ErrorAction Stop; ') +
    '    $touched += $adapter.Name ' +
    '  } catch { } ' +
    '}; ' +
    'Clear-DnsClientCache; ' +
    'ConvertTo-Json @($touched) -Compress'
  const { stdout } = await execTracked(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', psUtf8(script)],
    { timeout: 60_000, windowsHide: true }
  )
  const touched = parseJsonStringArray(stdout)
  // Reporting success while nothing changed is exactly the v1.0.1 failure.
  if (!touched.length) {
    throw new Error('No connected physical network adapter was found to configure')
  }
  return touched
}

// ─── Hosts file ───────────────────────────────────────────────────────────────

export const HOSTS_BLOCK_START = '# BEGIN REDRUM Optimizer'
export const HOSTS_BLOCK_END = '# END REDRUM Optimizer'

const HOSTNAME =
  /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

export function isSafeHostname(host: string): boolean {
  return host.length <= 253 && HOSTNAME.test(host)
}

/**
 * Rewrites the delimited block this app owns, leaving the rest of the file alone.
 *
 * v1.0.1 appended its downloaded list to the end of the hosts file with
 * `Add-Content` and had no way to remove it again — so applying the tweak twice
 * doubled the entries, and nothing could ever undo it. Owning a delimited block
 * means re-applying is idempotent and reverting removes exactly what this app
 * added and nothing a user put there by hand.
 *
 * Pure so the editing is tested against real-world hosts files without touching
 * `%SystemRoot%\System32\drivers\etc\hosts`.
 */
export function rewriteHostsBlock(current: string, domains: string[]): string {
  const lines = current.split(/\r?\n/)
  const start = lines.findIndex((l) => l.trim() === HOSTS_BLOCK_START)
  const end = lines.findIndex((l) => l.trim() === HOSTS_BLOCK_END)

  // A start without a matching end (hand-edited, or an interrupted write) would
  // make a naive splice eat the rest of the file. Drop only the marker line.
  const before = start === -1 ? lines : lines.slice(0, start)
  const after = end === -1 ? (start === -1 ? [] : lines.slice(start + 1)) : lines.slice(end + 1)

  const block = domains.length
    ? [HOSTS_BLOCK_START, ...domains.map((d) => `0.0.0.0 ${d}`), HOSTS_BLOCK_END]
    : []

  const result = [...before, ...block, ...after]
  // Collapse the blank runs that repeated edits would otherwise leave behind.
  const collapsed = result.filter(
    (line, i) => line.trim() !== '' || (result[i - 1] ?? '').trim() !== ''
  )
  // Windows tolerates LF here, but every other tool that writes this file uses
  // CRLF and a mixed file is a nuisance to read.
  return collapsed.join('\r\n').replace(/(\r\n)+$/, '') + '\r\n'
}

export function hostsPath(): string {
  return join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts')
}

export async function writeHostsBlock(domains: string[]): Promise<void> {
  for (const domain of domains) {
    if (!isSafeHostname(domain)) throw new Error(`Invalid hostname: ${domain}`)
  }
  const path = hostsPath()
  let current = ''
  try {
    current = await readFile(path, 'utf8')
  } catch (cause: any) {
    // A missing hosts file is unusual but legal; anything else is a real failure
    // and must not be papered over by writing a fresh file over the top.
    if (cause?.code !== 'ENOENT') throw cause
  }
  await writeFile(path, rewriteHostsBlock(current, domains), 'utf8')
  await execTracked(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', psUtf8('Clear-DnsClientCache')],
    { timeout: 15_000, windowsHide: true }
  ).catch(() => undefined)
}

// ─── Path deletion ────────────────────────────────────────────────────────────

/**
 * Paths a tweak is allowed to delete, as prefixes after expansion.
 *
 * `delete-path` exists for one tweak (`aifiles`), which removes the Copilot and
 * Windows AI payloads. An allowlist means a catalogue edit cannot turn it into a
 * recursive delete of anywhere else — and these paths sit under WindowsApps and
 * SystemApps, so a mistake here is not recoverable.
 */
const DELETABLE_PREFIXES = [
  'WindowsApps\\Microsoft.Copilot',
  'WindowsApps\\Microsoft.Windows.Ai',
  'Packages\\Microsoft.Copilot',
  'Packages\\Microsoft.Windows.Ai',
  'SystemApps\\Microsoft.Windows.Copilot'
]

export function isDeletablePath(expanded: string): boolean {
  // Case-insensitive, like the filesystem. A `..` anywhere is refused outright
  // rather than normalised, because a path that needed normalising to pass is
  // not a path the catalogue meant to write.
  if (expanded.includes('..')) return false
  const lower = expanded.toLowerCase()
  return DELETABLE_PREFIXES.some((prefix) => lower.includes(prefix.toLowerCase()))
}

/**
 * Deletes the entries matching a path that may end in `*`.
 *
 * Returns what went, so the outcome can distinguish "removed four folders" from
 * "matched nothing" — v1.0.1 reported neither, and its `Remove-Item -Force` on
 * these TrustedInstaller-owned folders usually failed silently.
 */
export async function writeDeletePath(pattern: string): Promise<string[]> {
  if (!isDeletablePath(pattern)) {
    throw new Error(`Refusing to delete a path outside the allowed set: ${pattern}`)
  }
  const parent = dirname(pattern)
  const leaf = basename(pattern)
  if (!leaf.endsWith('*')) {
    await rm(pattern, { recursive: true, force: true })
    return [pattern]
  }
  const prefix = leaf.slice(0, -1).toLowerCase()
  let entries: string[]
  try {
    entries = await readdir(parent)
  } catch {
    return []
  }
  const removed: string[] = []
  for (const entry of entries) {
    if (!entry.toLowerCase().startsWith(prefix)) continue
    const full = join(parent, entry)
    if (!isDeletablePath(full)) continue
    try {
      await rm(full, { recursive: true, force: true })
      removed.push(full)
    } catch {
      // Left for the outcome to report as a partial result; these folders are
      // owned by TrustedInstaller and some will refuse even when elevated.
    }
  }
  return removed
}

// ─── Folder migration ─────────────────────────────────────────────────────────

/**
 * A OneDrive placeholder — a file whose contents live only in the cloud.
 *
 * `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS` (0x400000) is what "Files On-Demand"
 * sets, and `FILE_ATTRIBUTE_OFFLINE` (0x1000) covers the older form. Moving one
 * of these out of the synced folder and then deleting the folder destroys the
 * only copy the user has — which is exactly what v1.0.1's `robocopy /mov`
 * followed by `Remove-Item -Recurse -Force` did, unattended, from a checkbox.
 */
export const RECALL_ON_DATA_ACCESS = 0x400000
export const OFFLINE = 0x1000

export function isCloudOnly(attributes: number): boolean {
  return (attributes & RECALL_ON_DATA_ACCESS) !== 0 || (attributes & OFFLINE) !== 0
}

export interface MigrationReport {
  moved: number
  /** Files left behind because they are cloud-only. */
  cloudOnly: string[]
  /** True when the source folder was removed. */
  sourceRemoved: boolean
}

/** Every file under a folder, with its attributes, as one PowerShell call. */
async function listWithAttributes(root: string): Promise<{ path: string; attributes: number }[]> {
  const script =
    `Get-ChildItem -LiteralPath '${root.replace(/'/g, "''")}' -Recurse -Force -File -ErrorAction SilentlyContinue | ` +
    'ForEach-Object { @{ path = $_.FullName; attributes = [int]$_.Attributes } } | ' +
    'ConvertTo-Json -Compress -Depth 3'
  const { stdout } = await execTracked(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', psUtf8(script)],
    { timeout: 120_000, windowsHide: true }
  )
  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed: unknown = JSON.parse(trimmed)
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  return rows
    .filter(
      (r): r is { path: string; attributes: number } =>
        !!r && typeof r === 'object' && typeof (r as any).path === 'string'
    )
    .map((r) => ({ path: r.path, attributes: Number(r.attributes) || 0 }))
}

/**
 * Moves a folder's contents elsewhere, then removes it — with both guards.
 *
 * `requireNoCloudOnly` aborts before moving anything if any file is a
 * placeholder. `verifyBeforeDelete` refuses to remove the source unless every
 * file arrived. Neither existed in v1.0.1, and without them this operation can
 * lose data that cannot be recovered.
 */
export async function writeMigrateFolder(
  from: string,
  to: string,
  requireNoCloudOnly: boolean,
  verifyBeforeDelete: boolean
): Promise<MigrationReport> {
  let files: { path: string; attributes: number }[]
  try {
    files = await listWithAttributes(from)
  } catch {
    // Nothing to migrate is a success, not a failure: the folder may already be
    // gone from an earlier run.
    return { moved: 0, cloudOnly: [], sourceRemoved: false }
  }

  const cloudOnly = files.filter((f) => isCloudOnly(f.attributes)).map((f) => f.path)
  if (requireNoCloudOnly && cloudOnly.length) {
    throw new Error(
      `${cloudOnly.length} file(s) under ${from} exist only in the cloud. ` +
        'Make them available offline first, or they would be lost. Nothing was moved.'
    )
  }

  let moved = 0
  for (const file of files) {
    if (isCloudOnly(file.attributes)) continue
    const relative = file.path.slice(from.length).replace(/^[\\/]+/, '')
    const target = join(to, relative)
    await mkdir(dirname(target), { recursive: true })
    try {
      await rename(file.path, target)
      moved += 1
    } catch {
      // A target that already exists, or a locked file. Counted as not moved, so
      // the verification below refuses to delete the source.
    }
  }

  let sourceRemoved = false
  const movedEverything = moved === files.length - cloudOnly.length
  if (!verifyBeforeDelete || movedEverything) {
    // Still only when nothing is left: a cloud-only file remaining is reason
    // enough to keep the folder, since that is where its only copy lives.
    if (!cloudOnly.length) {
      const remaining = await listWithAttributes(from).catch(() => [])
      if (!remaining.length) {
        await rm(from, { recursive: true, force: true })
        sourceRemoved = true
      }
    }
  }

  return { moved, cloudOnly, sourceRemoved }
}

/** Used by the engine to report a migration in one line. */
export async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}
