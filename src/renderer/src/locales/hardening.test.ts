import { readFileSync, readdirSync, statSync } from 'fs'
import { resolve } from 'path'
import { describe, expect, it } from 'vitest'
import { KNOWN_BLOATWARE } from '../../../main/ipc/debloater.ipc'

/**
 * The privacy settings and the bloatware catalogue live in the main process,
 * where they still carry their English text so the CLI can print it without a
 * renderer. The UI reads the same entries out of these files instead, keyed by
 * id and package name. Nothing else would notice the two drifting apart: a
 * missing key simply falls back to English, which is invisible in review and
 * is exactly the bug a Spanish user reported.
 *
 * Phase 7 filled all 30 locales, so the checks below run over every one of
 * them rather than over Spanish alone — a new locale is covered the moment its
 * folder appears, and a locale left at the English fallback fails here.
 */

const LOCALES = resolve('src/renderer/src/locales')

type Settings = Record<string, { label: string; description: string }>
type Packages = Record<string, string>
type Hardening = { privacy: { settings: Settings }; debloater: { packages: Packages } }

const read = (lang: string): Hardening =>
  JSON.parse(readFileSync(resolve(LOCALES, lang, 'hardening.json'), 'utf8'))

const languages = readdirSync(LOCALES).filter((entry) =>
  statSync(resolve(LOCALES, entry)).isDirectory()
)
const translated = languages.filter((lang) => lang !== 'en')

const en = read('en')
const enSettings = en.privacy.settings
const enPackages = en.debloater.packages

describe('hardening locales', () => {
  it('ships the locales the app offers', () => {
    expect(languages).toContain('en')
    expect(languages).toContain('es')
    expect(languages.length).toBe(30)
  })
})

describe('bloatware descriptions', () => {
  it('keeps the English text in step with the catalogue it falls back to', () => {
    const drifted = KNOWN_BLOATWARE.filter(
      (app) => enPackages[app.packageName] !== app.description
    ).map((app) => app.packageName)
    expect(drifted).toEqual([])
  })

  it('describes no package the catalogue has dropped', () => {
    const known = new Set(KNOWN_BLOATWARE.map((app) => app.packageName))
    expect(Object.keys(enPackages).filter((pkg) => !known.has(pkg))).toEqual([])
  })

  it.each(languages)('describes every package in the catalogue, in %s', (lang) => {
    const packages = read(lang).debloater.packages
    const missing = KNOWN_BLOATWARE.filter((app) => !packages[app.packageName]).map(
      (app) => app.packageName
    )
    expect(missing).toEqual([])
  })

  it.each(translated)('actually translates the descriptions into %s', (lang) => {
    const packages = read(lang).debloater.packages
    const untranslated = Object.keys(enPackages).filter(
      (pkg) => packages[pkg] === enPackages[pkg]
    )
    expect(untranslated).toEqual([])
  })
})

describe('privacy setting names', () => {
  it.each(languages)('gives every setting a label and a description in %s', (lang) => {
    const settings = read(lang).privacy.settings
    const missing = Object.keys(enSettings).filter(
      (id) => !settings[id]?.label || !settings[id]?.description
    )
    expect(missing).toEqual([])
  })

  it.each(translated)('translates every description into %s', (lang) => {
    const settings = read(lang).privacy.settings
    const untranslated = Object.keys(enSettings).filter(
      (id) => settings[id].description === enSettings[id].description
    )
    expect(untranslated).toEqual([])
  })

  it.each(translated)('describes no setting the catalogue has dropped in %s', (lang) => {
    const settings = read(lang).privacy.settings
    const known = new Set(Object.keys(enSettings))
    expect(Object.keys(settings).filter((id) => !known.has(id))).toEqual([])
  })
})
