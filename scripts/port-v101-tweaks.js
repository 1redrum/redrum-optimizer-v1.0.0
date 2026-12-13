#!/usr/bin/env node
/**
 * One-off port of the registry tweaks from redrum-optimizer-v1.0.1 into the
 * declarative catalogue this app uses.
 *
 * v1.0.1 stored each tweak as a list of raw PowerShell lines in
 * `app/src/assets/js/scripts.ts`, and the tab each one belongs to is only
 * discoverable from the markup in `app/src/components/MainPage.astro`. Both are
 * parsed here so the catalogue is *derived* from the original rather than
 * retyped — 79 of the 126 tweaks are plain `reg add` calls, and a transcription
 * slip in any one of them would silently write the wrong value to the registry.
 *
 * Only `reg add` tweaks are emitted. Everything procedural (services, Appx,
 * powercfg, DISM, DNS) is hand-written in the sibling catalogue files, because
 * those need ordering, verification and reboot semantics that no parser can infer.
 *
 * Usage:
 *   node scripts/port-v101-tweaks.js <path-to-v1.0.1-repo> [--write]
 *
 * Without `--write` it prints a report and emits nothing, so the port can be
 * diffed before it lands.
 */

const { readFileSync, writeFileSync } = require('fs')
const { execFileSync } = require('child_process')
const { join } = require('path')

const SRC = process.argv[2]
const WRITE = process.argv.includes('--write')

if (!SRC) {
  console.error('usage: node scripts/port-v101-tweaks.js <path-to-v1.0.1-repo> [--write]')
  process.exit(2)
}

const CATALOG = join(__dirname, '..', 'src', 'shared', 'tweaks', 'catalog')
const OUT = join(CATALOG, 'registry.ts')
/**
 * Second output: the `reg add` actions belonging to tweaks that *also* do
 * something procedural (disable a task, reconfigure a service, run DISM).
 *
 * Those tweaks are composed by hand in the sibling catalogue files, but their
 * registry half is often huge — `wtelemetry` alone carries 40 values — and
 * retyping it is exactly the error-prone step this script exists to avoid. So
 * the parser extracts it here and the hand-written definition spreads it in:
 *
 *   actions: [...REGISTRY_PARTIALS.wtelemetry, { kind: 'task-enabled', … }]
 */
const OUT_PARTIAL = join(CATALOG, 'registry-partials.ts')

// ─── Risk classification ──────────────────────────────────────────────────────
// Assigned deliberately, not inferred: only a human can say that capping
// Defender's scan CPU is riskier than hiding the Widgets button. Anything absent
// falls back to the per-group default below.
const RISK = {
  // Turns off a real security boundary.
  coreisolation: 'high',
  limitdefender: 'high',
  bitlocker: 'high',
  wpbt: 'high',
  biometrics: 'high',
  lockscreencamera: 'medium',
  // Removes or neuters a shipped component.
  debloatedge: 'medium',
  debloatbrave: 'medium',
  msstoreupdates: 'medium',
  consumerfeatures: 'medium',
  recall: 'medium',
  notepadrewrite: 'medium',
  paintai: 'medium',
  hideai: 'medium',
  // Changes update behaviour — users who forget this is on stop getting patches.
  securityupdate: 'high',
  updatepause: 'high',
  driverupdates: 'medium',
  deliveryoptimization: 'medium',
  meteredconnection: 'medium',
  // Performance knobs with real side effects.
  hags: 'medium',
  ipv6: 'medium',
  storagesense: 'medium',
  faststartup: 'medium',
  mousedelay: 'low',
  transparency: 'low',
  // Cosmetic.
  darkmode: 'low',
  filextensions: 'low',
  hiddenfiles: 'low',
  classicmenu: 'low',
  endtask: 'low',
  recentapps: 'low',
  homegallery: 'low',
  taskbarleft: 'low',
  stickykeys: 'low',
  numlockstartup: 'low',
  snapflyout: 'low',
  detailedbsod: 'low',
  verboselogon: 'low',
  mpo: 'medium',
  utctime: 'medium',
  // Gaming.
  fullscreenoptimizations: 'low',
  windowedoptimizations: 'low',
  mouseacc: 'low',
  gamemode: 'low',
  gamebar: 'low',
  screenrecording: 'low'
}

const GROUP_DEFAULT_RISK = {
  tools: 'medium',
  debloat: 'medium',
  privacy: 'medium',
  telemetry: 'medium',
  gaming: 'low',
  performance: 'medium',
  misc: 'low'
}

/** Needs a restart before Windows picks the change up. */
const NEEDS_REBOOT = new Set([
  'coreisolation',
  'ipv6',
  'hags',
  'wpbt',
  'faststartup',
  'utctime',
  'mpo',
  'taskbarleft',
  'classicmenu',
  'verboselogon',
  'numlockstartup'
])

/** Excluded from basic/strict/extreme regardless of what v1.0.1 did. */
const EXCLUDE_FROM_PRESETS = new Set(['coreisolation', 'limitdefender', 'securityupdate'])

/**
 * Tweaks v1.0.1 rendered as radios rather than switches, so only one of the
 * siblings can be selected. `securityupdate` is the only one that falls out of
 * the generator — the other two update policies, the power plans and the DNS
 * providers are all hand-written — and without the group it could be queued
 * alongside `disableupdate`, which sets the same values to conflicting data.
 */
const EXCLUSIVE_GROUP = { securityupdate: 'update-policy' }

// ─── Parse the tab → tweak-id mapping out of MainPage.astro ───────────────────
const TAB_TO_GROUP = {
  tools: 'tools',
  debloat: 'debloat',
  privacy: 'privacy',
  telemetry: 'telemetry',
  gaming: 'gaming',
  performance: 'performance',
  miscellanous: 'misc'
}

function readGroups() {
  const astro = readFileSync(join(SRC, 'app', 'src', 'components', 'MainPage.astro'), 'utf8')
  const parts = astro.split(/<Tab tab="([^"]+)"/)
  const groups = new Map()
  for (let i = 1; i < parts.length; i += 2) {
    const group = TAB_TO_GROUP[parts[i]]
    if (!group) continue // install / script / localizations carry no tweaks
    for (const m of parts[i + 1].matchAll(/inputId[:=]\s*"([^"]+)"/g)) {
      if (!groups.has(m[1])) groups.set(m[1], group)
    }
  }
  return groups
}

// ─── Parse the tweak bodies out of scripts.ts ─────────────────────────────────
function readBlocks() {
  const src = readFileSync(join(SRC, 'app', 'src', 'assets', 'js', 'scripts.ts'), 'utf8')
  const blocks = new Map()
  const re = /^ {4}([A-Za-z0-9_]+): \[(.*?)^ {4}\],/gms
  for (const m of src.matchAll(re)) blocks.set(m[1], m[2])
  return blocks
}

/**
 * Pull the quoted command strings out of one block.
 *
 * The entries are JS string literals, so a literal backslash appears as `\\`
 * in the file and a Windows registry path is written `HKLM\\SOFTWARE\\…`.
 * Unescaping is what turns that back into the path reg.exe expects.
 */
function commandsOf(body) {
  const out = []
  for (const line of body.split('\n')) {
    const trimmed = line.trim().replace(/,$/, '')
    if (!trimmed) continue
    const m = trimmed.match(/^(['"`])([\s\S]*)\1$/)
    if (!m) continue
    const quote = m[1]
    let text = m[2]
    // Only the escapes these literals actually use.
    text = text.replace(/\\\\/g, '\\')
    if (quote === "'") text = text.replace(/\\'/g, "'")
    if (quote === '"') text = text.replace(/\\"/g, '"')
    out.push(text)
  }
  return out
}

/**
 * `reg add "KEY" /v "NAME" /t TYPE /d DATA /f` → an action.
 *
 * Returns a tagged result rather than a bare null, because "this is not a
 * registry command" and "this IS a registry command I cannot represent" need
 * opposite handling: the first is expected and ignored, the second has to be
 * reported so the hand-written definition covers it instead of quietly losing a
 * value. v1.0.1 uses `/ve` (default value) and `REG_MULTI_SZ` in a few places,
 * and neither has a representation in TweakAction.
 */
function parseRegAdd(cmd) {
  if (!/^reg add\s/i.test(cmd)) return { ok: false, reason: 'not-registry' }
  const key = cmd.match(/^reg add\s+"([^"]+)"/i) || cmd.match(/^reg add\s+(\S+)/i)
  const name = cmd.match(/\/v\s+"([^"]+)"/i) || cmd.match(/\/v\s+(\S+)/i)
  // v1.0.1 writes the type both ways — `/t REG_DWORD` and `/t "REG_DWORD"` — and
  // missing the quoted form silently falls through to the REG_SZ default below,
  // which would write a string where Windows expects a DWORD.
  const type = cmd.match(/\/t\s+"?(REG_\w+)"?/i)
  const data = cmd.match(/\/d\s+"([^"]*)"/i) || cmd.match(/\/d\s+(\S+)/i)
  if (!key) return { ok: false, reason: 'unsupported: no key' }
  // `/t` is optional; reg.exe defaults to REG_SZ.
  const regType = (type ? type[1] : 'REG_SZ').toUpperCase()

  // `/ve` addresses the key's unnamed default value instead of a named one.
  if (/\s\/ve(\s|$)/i.test(cmd)) {
    const raw = data ? data[1] : ''
    return {
      ok: true,
      action:
        regType === 'REG_DWORD'
          ? { kind: 'registry-default', key: key[1], valueType: 'dword', value: Number(raw) }
          : { kind: 'registry-default', key: key[1], valueType: 'string', value: raw }
    }
  }
  if (regType === 'REG_MULTI_SZ') {
    if (!name) return { ok: false, reason: 'unsupported: MULTI_SZ without /v' }
    // Always written empty by v1.0.1 — a non-empty one would need \0 splitting.
    if (data) return { ok: false, reason: 'unsupported: non-empty MULTI_SZ' }
    return {
      ok: true,
      action: { kind: 'registry-multi-sz', key: key[1], name: name[1], values: [] }
    }
  }
  if (!name && !data) {
    // `reg add "KEY" /f` with no value. Either it marks an Appx package
    // deprovisioned, or it just pre-creates a key — and reg.exe creates missing
    // keys on the way to a value anyway, so the latter is redundant.
    const deprovisioned = key[1].match(/\\Deprovisioned\\([^\\]+)$/i)
    if (deprovisioned)
      return { ok: true, action: { kind: 'appx-deprovision', package: deprovisioned[1] } }
    // Representable as nothing at all, which is not a loss: dropping it changes
    // no outcome. `action: null` keeps the tweak eligible to be emitted whole.
    return {
      ok: true,
      action: null,
      note: 'dropped key-only add (reg.exe creates keys implicitly)'
    }
  }
  if (!name || !data) return { ok: false, reason: 'unsupported: /v without /d' }
  if (regType === 'REG_DWORD') {
    const value = Number(data[1])
    if (!Number.isInteger(value)) return { ok: false, reason: `unsupported: DWORD data ${data[1]}` }
    return { ok: true, action: { kind: 'registry-dword', key: key[1], name: name[1], value } }
  }
  if (regType === 'REG_SZ') {
    return {
      ok: true,
      action: { kind: 'registry-string', key: key[1], name: name[1], value: data[1] }
    }
  }
  return { ok: false, reason: `unsupported: ${regType}` }
}

// ─── Build ────────────────────────────────────────────────────────────────────
const groups = readGroups()
const blocks = readBlocks()

const emitted = []
const skipped = []
/** id → the reg-add actions of a tweak that also does procedural work. */
const partials = new Map()

for (const [id, body] of blocks) {
  const commands = commandsOf(body).filter((c) => !/^Write-Host/i.test(c))
  if (!commands.length) {
    skipped.push([id, 'no commands (handled as a package/feature group)'])
    continue
  }
  const parsed = commands.map((cmd) => ({ cmd, result: parseRegAdd(cmd) }))

  // Independent cross-check of every successful parse. The registry type decides
  // whether Windows reads the value at all, so a mis-parse is silent rather than
  // loud: a REG_SZ "1" where a policy expects a DWORD simply does nothing.
  for (const { cmd, result } of parsed) {
    if (!result.ok || !result.action) continue
    // Only the two named-value kinds carry a type that could be mis-parsed; the
    // default-value, MULTI_SZ and deprovision kinds encode it structurally.
    if (result.action.kind !== 'registry-dword' && result.action.kind !== 'registry-string')
      continue
    if (/REG_DWORD/i.test(cmd) !== (result.action.kind === 'registry-dword')) {
      console.error(`\n${id}: parsed ${result.action.kind} from a command that says otherwise:`)
      console.error(`  ${cmd}`)
      process.exit(1)
    }
  }

  // A registry command the parser recognises but cannot represent would vanish
  // without trace, so it is always surfaced — whether the tweak is emitted whole
  // or handed over as a partial, the author has to account for it by hand.
  const unrepresentable = parsed.filter((p) => !p.result.ok && p.result.reason !== 'not-registry')
  for (const { cmd, result } of unrepresentable) {
    console.warn(`  ! ${id}: ${result.reason}`)
    console.warn(`      ${cmd}`)
  }

  const group = groups.get(id)

  if (parsed.some((p) => !p.result.ok)) {
    // Mixed tweak: hand-written, but the parser still hands over its registry
    // half so the long value lists are never retyped.
    const regActions = parsed
      .filter((p) => p.result.ok && p.result.action)
      .map((p) => p.result.action)
    if (regActions.length) partials.set(id, regActions)
    const notes = []
    if (regActions.length) notes.push(`${regActions.length} reg values as a partial`)
    if (unrepresentable.length) notes.push(`${unrepresentable.length} NOT representable`)
    skipped.push([id, `hand-written${notes.length ? ` (${notes.join(', ')})` : ''}`])
    continue
  }
  if (!group) {
    skipped.push([id, 'no tab in MainPage.astro'])
    continue
  }
  const actions = parsed.map((p) => p.result.action).filter(Boolean)
  emitted.push({
    id,
    group,
    risk: RISK[id] || GROUP_DEFAULT_RISK[group],
    labelKey: `tweaks.${id}.label`,
    requiresAdmin: actions.some((a) => a.key.toUpperCase().startsWith('HKLM')),
    requiresReboot: NEEDS_REBOOT.has(id),
    excludeFromPresets: EXCLUDE_FROM_PRESETS.has(id),
    exclusiveGroup: EXCLUSIVE_GROUP[id],
    actions
  })
}

emitted.sort((a, b) => a.group.localeCompare(b.group) || a.id.localeCompare(b.id))

function ts(value) {
  return JSON.stringify(value)
}

/** One TweakAction as a TypeScript object literal. */
function renderAction(a) {
  switch (a.kind) {
    case 'registry-dword':
      return `{ kind: 'registry-dword', key: ${ts(a.key)}, name: ${ts(a.name)}, value: ${a.value} }`
    case 'registry-string':
      return `{ kind: 'registry-string', key: ${ts(a.key)}, name: ${ts(a.name)}, value: ${ts(a.value)} }`
    case 'registry-default':
      return `{ kind: 'registry-default', key: ${ts(a.key)}, valueType: ${ts(a.valueType)}, value: ${
        a.valueType === 'dword' ? a.value : ts(a.value)
      } }`
    case 'registry-multi-sz':
      return `{ kind: 'registry-multi-sz', key: ${ts(a.key)}, name: ${ts(a.name)}, values: ${ts(a.values)} }`
    case 'appx-deprovision':
      return `{ kind: 'appx-deprovision', package: ${ts(a.package)} }`
    default:
      throw new Error(`renderAction: unhandled kind ${a.kind}`)
  }
}

function renderTweak(t) {
  const lines = [
    '  {',
    `    id: ${ts(t.id)},`,
    `    group: ${ts(t.group)},`,
    `    risk: ${ts(t.risk)},`,
    `    labelKey: ${ts(t.labelKey)},`,
    `    requiresAdmin: ${t.requiresAdmin},`
  ]
  if (t.requiresReboot) lines.push('    requiresReboot: true,')
  if (t.excludeFromPresets) lines.push('    excludeFromPresets: true,')
  if (t.exclusiveGroup) lines.push(`    exclusiveGroup: ${ts(t.exclusiveGroup)},`)
  lines.push('    actions: [')
  for (const a of t.actions) lines.push(`      ${renderAction(a)},`)
  lines.push('    ]')
  lines.push('  }')
  return lines.join('\n')
}

const header = `/**
 * Registry tweaks ported from redrum-optimizer-v1.0.1.
 *
 * GENERATED by scripts/port-v101-tweaks.js — do not edit by hand. Re-run the
 * script against the v1.0.1 checkout to regenerate. Risk levels, reboot flags
 * and preset exclusions are curated inside that script, not inferred.
 *
 * ${emitted.length} tweaks, covering every entry in v1.0.1 whose script body was
 * nothing but \`reg add\` calls. The procedural ones (services, Appx, powercfg,
 * DISM, DNS) live in the sibling files in this folder.
 */

import type { TweakDef } from '../types'

export const REGISTRY_TWEAKS: TweakDef[] = [
`

const file = header + emitted.map(renderTweak).join(',\n') + '\n]\n'

const byGroup = {}
for (const t of emitted) byGroup[t.group] = (byGroup[t.group] || 0) + 1

console.log(`ported ${emitted.length} registry tweaks`)
for (const [g, n] of Object.entries(byGroup).sort()) console.log(`  ${g.padEnd(12)} ${n}`)
console.log(`\nskipped ${skipped.length} (handled elsewhere):`)
for (const [id, why] of skipped) console.log(`  ${id.padEnd(26)} ${why}`)

const partialHeader = `/**
 * Registry halves of the mixed tweaks ported from redrum-optimizer-v1.0.1.
 *
 * GENERATED by scripts/port-v101-tweaks.js — do not edit by hand.
 *
 * These tweaks also disable scheduled tasks, reconfigure services or run DISM,
 * so their definitions are hand-written in the sibling catalogue files. Only the
 * \`reg add\` values live here, so that a 40-value list like \`wtelemetry\` is
 * derived from the original source instead of retyped:
 *
 *   actions: [...REGISTRY_PARTIALS.wtelemetry, { kind: 'task-enabled', … }]
 */

import type { TweakAction } from '../types'

export const REGISTRY_PARTIALS: Record<string, TweakAction[]> = {
`

const partialBody = [...partials.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([id, actions]) => {
    const rows = actions.map((a) => `    ${renderAction(a)},`)
    return `  ${id}: [\n${rows.join('\n')}\n  ]`
  })
  .join(',\n')

const partialFile = partialHeader + partialBody + '\n}\n'

if (WRITE) {
  writeFileSync(OUT_PARTIAL, partialFile, 'utf8')
  writeFileSync(OUT, file, 'utf8')
  // The emitter does not try to match the repo's Prettier config by hand, so the
  // generated file would otherwise fail `npm run format:check`. Prettier's own
  // entry point is run through node directly — `npx` resolves to a shell script
  // that execFileSync cannot launch on Windows without a shell.
  execFileSync(
    process.execPath,
    [require.resolve('prettier/bin/prettier.cjs'), '--write', OUT, OUT_PARTIAL],
    { stdio: 'inherit' }
  )
  console.log(`\nwrote ${OUT}`)
  console.log(`wrote ${OUT_PARTIAL} (${partials.size} partials)`)
} else {
  console.log('\n(dry run — pass --write to emit)')
}
