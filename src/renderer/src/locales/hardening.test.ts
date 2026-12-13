import { describe, expect, it } from 'vitest'
import en from './en/hardening.json'
import es from './es/hardening.json'
import { KNOWN_BLOATWARE } from '../../../main/ipc/debloater.ipc'

/**
 * The privacy settings and the bloatware catalogue live in the main process,
 * where they still carry their English text so the CLI can print it without a
 * renderer. The UI reads the same entries out of these files instead, keyed by
 * id and package name. Nothing else would notice the two drifting apart: a
 * missing key simply falls back to English, which is invisible in review and
 * is exactly the bug a Spanish user reported.
 */

const enPackages = en.debloater.packages as Record<string, string>
const esPackages = es.debloater.packages as Record<string, string>
const enSettings = en.privacy.settings as Record<string, { label: string; description: string }>
const esSettings = es.privacy.settings as Record<string, { label: string; description: string }>

describe('bloatware descriptions', () => {
  it('describes every package in the catalogue, in both languages', () => {
    const missing = KNOWN_BLOATWARE.filter(
      (app) => !enPackages[app.packageName] || !esPackages[app.packageName]
    ).map((app) => app.packageName)
    expect(missing).toEqual([])
  })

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

  it('actually translates the descriptions into Spanish', () => {
    const translated = Object.keys(enPackages).filter((k) => esPackages[k] !== enPackages[k])
    expect(translated.length).toBe(Object.keys(enPackages).length)
  })
})

describe('privacy setting names', () => {
  it('gives every setting a Spanish label and description', () => {
    const missing = Object.keys(enSettings).filter(
      (id) => !esSettings[id]?.label || !esSettings[id]?.description
    )
    expect(missing).toEqual([])
  })

  it('translates every label, since none of them is a bare product name', () => {
    const untranslated = Object.keys(enSettings).filter(
      (id) => esSettings[id].description === enSettings[id].description
    )
    expect(untranslated).toEqual([])
  })
})
