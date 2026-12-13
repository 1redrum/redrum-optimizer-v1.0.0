/**
 * Validators shared by the tweak engine, the tweak writers and the
 * `autounattend.xml` script generator.
 *
 * These live here, rather than beside the code that first needed them, because
 * two different things now turn catalogue values into PowerShell: the engine,
 * which runs it, and `buildTweakScript`, which writes it into an answer file
 * for Setup to run later. A second copy of a pattern is a second thing to keep
 * in step, and the failure when it drifts is silent — the stricter side keeps
 * refusing while the looser side interpolates the value into a script. One
 * definition makes that impossible.
 */

/**
 * `*` is allowed because the catalogue genuinely needs it — v1.0.1 matched
 * `*Microsoft.WindowsStore*` and `*WebExperience*` — but nothing else is. A
 * quote, `$`, `;` or a backtick would end the PowerShell string and run as code,
 * and this value is interpolated into a script.
 */
const APPX_PATTERN = /^[A-Za-z0-9._*-]{1,128}$/

export function isSafeAppxPattern(pattern: string): boolean {
  return APPX_PATTERN.test(pattern)
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const IPV6 = /^[0-9A-Fa-f:]{2,45}$/

export function isSafeDnsServer(address: string, family: 'ipv4' | 'ipv6'): boolean {
  return family === 'ipv4' ? IPV4.test(address) : IPV6.test(address)
}

const HOSTNAME =
  /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

export function isSafeHostname(host: string): boolean {
  return host.length <= 253 && HOSTNAME.test(host)
}

/**
 * Native tools a `run` action is allowed to launch.
 *
 * The catalogue is compiled in rather than user input, but an allowlist means a
 * future catalogue edit cannot turn `run` into arbitrary execution, and nothing
 * arriving over IPC can either. The generated answer file honours it too: a
 * command the engine would refuse must not reach a script that runs elevated at
 * first logon with nobody watching.
 */
const RUNNABLE = new Set([
  'secedit',
  'net',
  'manage-bde',
  'onedrivesetup.exe',
  'setup.exe',
  'powercfg'
])

export function isRunnable(command: string): boolean {
  const leaf = command.split('\\').pop()?.toLowerCase() ?? ''
  return RUNNABLE.has(leaf)
}

/** Win32 service start types, as `sc.exe config start=` spells them. */
export const SERVICE_START_MODE: Record<number, string> = {
  0: 'boot',
  1: 'system',
  2: 'auto',
  3: 'demand',
  4: 'disabled'
}
