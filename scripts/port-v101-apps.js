#!/usr/bin/env node
/**
 * One-off port of the app installer catalogue from redrum-optimizer-v1.0.1.
 *
 * v1.0.1 spread this over three places: two near-identical 440-line functions in
 * `app/src/assets/js/appinstall.ts` holding the Chocolatey and Winget package ids
 * keyed by a short internal id, and the display names and categories in the
 * `AppGroup` markup of `app/src/components/MainPage.astro`. All three are parsed
 * and joined here — 350 apps × 2 package managers is 700 identifiers, and hand-
 * copying them is how you end up installing the wrong package.
 *
 * Every id is checked against the patterns `software-updater.ts` already enforces
 * before an install can run, so a package that would be rejected at runtime is
 * caught now instead.
 *
 * Usage:
 *   node scripts/port-v101-apps.js <path-to-v1.0.1-repo> [--write]
 */

const { readFileSync, writeFileSync } = require('fs')
const { execFileSync } = require('child_process')
const { join } = require('path')

const SRC = process.argv[2]
const WRITE = process.argv.includes('--write')

if (!SRC) {
  console.error('usage: node scripts/port-v101-apps.js <path-to-v1.0.1-repo> [--write]')
  process.exit(2)
}

const OUT = join(__dirname, '..', 'src', 'shared', 'tweaks', 'apps-catalog.ts')

/**
 * Copied byte for byte from src/main/services/software-updater.ts — these are
 * the patterns an install is actually gated on at runtime, and the point of
 * checking them here is that this file stays identical to that one. The `\-` is
 * a redundant escape in the original; keeping it means a diff between the two
 * copies is always a real divergence rather than a cosmetic one.
 */
// eslint-disable-next-line no-useless-escape
const WINGET_ID_PATTERN = /^[\w][\w.+\-]{0,200}$/
const CHOCO_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,200}$/

/** `install.<key>` in the v1.0.1 locale files → our category slug. */
const CATEGORY_FROM_KEY = {
  'install.drivers': 'drivers',
  'install.browsers': 'browsers',
  'install.compression': 'compression',
  'install.gaming': 'gaming',
  'install.utilities': 'utilities',
  'install.protools': 'pro-tools',
  'install.microsoft': 'microsoft-tools',
  'install.multimedia': 'media',
  'install.communication': 'communication',
  'install.imaging': 'imaging',
  'install.documents': 'documents',
  'install.security': 'security',
  'install.developers': 'developers'
}

// ─── Package ids, per manager ─────────────────────────────────────────────────
/**
 * Both manager lists live inside a function, as `const appListX = [ … ]`. The
 * entries are `{ id: "Steam", url: "steam" }`, and an empty `url` means v1.0.1
 * knew the app was not available on that manager — it rendered a "no winget"
 * note next to it. Empty stays empty here rather than becoming a bad id.
 */
function readPackageIds(declaration) {
  const src = readFileSync(join(SRC, 'app', 'src', 'assets', 'js', 'appinstall.ts'), 'utf8')
  const start = src.indexOf(declaration)
  if (start === -1) throw new Error(`could not find ${declaration} in appinstall.ts`)
  // Up to the closing bracket of the array literal.
  const end = src.indexOf('\n  ]', start)
  const body = src.slice(start, end)
  const ids = new Map()
  for (const m of body.matchAll(/\{\s*id:\s*"([^"]+)",\s*url:\s*"([^"]*)"\s*\}/g)) {
    ids.set(m[1], m[2])
  }
  return ids
}

// ─── Display names and categories, from the markup ────────────────────────────
function readApps() {
  const astro = readFileSync(join(SRC, 'app', 'src', 'components', 'MainPage.astro'), 'utf8')
  const installTab = astro.split('<Tab tab="install"')[1].split('<Tab tab="script"')[0]
  const apps = []
  // Each AppGroup carries one category and its apps.
  for (const group of installTab.split('<AppGroup').slice(1)) {
    const keyMatch = group.match(/title=\{t\["([^"]+)"\]\}/)
    const category = keyMatch ? CATEGORY_FROM_KEY[keyMatch[1]] : undefined
    if (!category) {
      // Fatal, not a warning: an unmapped category silently drops every app in
      // it. Two keys were wrong on the first run and 63 apps vanished without
      // the output making it obvious.
      console.error(`unmapped AppGroup category: ${keyMatch ? keyMatch[1] : '(none)'}`)
      console.error('add it to CATEGORY_FROM_KEY — the apps in it would be dropped')
      process.exit(1)
    }
    const appsBlock = group.split('apps={[')[1]
    if (!appsBlock) continue
    for (const entry of appsBlock.split('{').slice(1)) {
      const title = entry.match(/title:\s*"([^"]+)"/)
      const inputId = entry.match(/inputId:\s*"([^"]+)"/)
      if (!title || !inputId) continue
      apps.push({ id: inputId[1], name: title[1], category })
    }
  }
  return apps
}

// ─── Build ────────────────────────────────────────────────────────────────────
const choco = readPackageIds('const appListChocolatey = [')
const winget = readPackageIds('const appListWinget = [')
const apps = readApps()

console.log(`markup apps: ${apps.length}  choco ids: ${choco.size}  winget ids: ${winget.size}`)

const emitted = []
const problems = []

for (const app of apps) {
  const c = (choco.get(app.id) ?? '').trim()
  const w = (winget.get(app.id) ?? '').trim()

  if (!choco.has(app.id) && !winget.has(app.id)) {
    problems.push(`${app.id}: in the markup but in neither package list`)
    continue
  }
  if (c && !CHOCO_ID_PATTERN.test(c)) {
    problems.push(`${app.id}: choco id "${c}" fails the pattern software-updater enforces`)
    continue
  }
  if (w && !WINGET_ID_PATTERN.test(w)) {
    problems.push(`${app.id}: winget id "${w}" fails the pattern software-updater enforces`)
    continue
  }
  if (!c && !w) {
    problems.push(`${app.id}: no package id on either manager`)
    continue
  }
  emitted.push({ ...app, choco: c || undefined, winget: w || undefined })
}

// Ids present in a package list but never rendered: dead entries in v1.0.1.
for (const id of new Set([...choco.keys(), ...winget.keys()])) {
  if (!apps.some((a) => a.id === id)) problems.push(`${id}: in a package list but not in the UI`)
}

const byCategory = {}
for (const app of emitted) byCategory[app.category] = (byCategory[app.category] || 0) + 1

console.log(`\nported ${emitted.length} apps`)
for (const [cat, n] of Object.entries(byCategory).sort()) console.log(`  ${cat.padEnd(18)} ${n}`)
console.log(`  winget only: ${emitted.filter((a) => a.winget && !a.choco).length}`)
console.log(`  choco only:  ${emitted.filter((a) => a.choco && !a.winget).length}`)
console.log(`  both:        ${emitted.filter((a) => a.choco && a.winget).length}`)

if (problems.length) {
  console.log(`\n${problems.length} problems:`)
  for (const p of problems) console.log(`  ! ${p}`)
}

const ts = (v) => JSON.stringify(v)

const categories = [...new Set(emitted.map((a) => a.category))].sort()

const file = `/**
 * App installer catalogue, ported from redrum-optimizer-v1.0.1.
 *
 * GENERATED by scripts/port-v101-apps.js — do not edit by hand.
 *
 * ${emitted.length} apps across ${categories.length} categories. Every package id here has been
 * checked against the same patterns \`software-updater.ts\` enforces before an
 * install runs, so nothing in this file can be rejected at that gate.
 *
 * An app may be missing one of the two managers: v1.0.1 shipped a blank package
 * id where the app was unavailable, and that is preserved as \`undefined\` rather
 * than guessed at, so the UI can grey out the manager that cannot install it.
 */

export type AppCategory =
${categories.map((c) => `  | ${ts(c)}`).join('\n')}

export interface CatalogApp {
  /** v1.0.1's internal id, kept so an imported v1.0.1 selection still resolves. */
  id: string
  name: string
  category: AppCategory
  /** Chocolatey package id, absent when the app is not on Chocolatey. */
  choco?: string
  /** Winget package id, absent when the app is not on Winget. */
  winget?: string
}

export const APP_CATALOG: CatalogApp[] = [
${emitted
  .map((a) => {
    const parts = [`id: ${ts(a.id)}`, `name: ${ts(a.name)}`, `category: ${ts(a.category)}`]
    if (a.choco) parts.push(`choco: ${ts(a.choco)}`)
    if (a.winget) parts.push(`winget: ${ts(a.winget)}`)
    return `  { ${parts.join(', ')} }`
  })
  .join(',\n')}
]

export const APPS_BY_ID: ReadonlyMap<string, CatalogApp> = new Map(
  APP_CATALOG.map((app) => [app.id, app])
)

export const APP_CATEGORIES: AppCategory[] = [
${categories.map((c) => `  ${ts(c)}`).join(',\n')}
]

/** Apps installable with the given manager. */
export function appsFor(manager: 'choco' | 'winget'): CatalogApp[] {
  return APP_CATALOG.filter((app) => app[manager] !== undefined)
}
`

if (WRITE) {
  writeFileSync(OUT, file, 'utf8')
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--write', OUT], {
    stdio: 'inherit'
  })
  console.log(`\nwrote ${OUT}`)
} else {
  console.log('\n(dry run — pass --write to emit)')
}
