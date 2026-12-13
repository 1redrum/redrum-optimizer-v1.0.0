import { describe, expect, it } from 'vitest'
import en from './en/optimizer.json'
import es from './es/optimizer.json'
import { ALL_TWEAKS } from '@shared/tweaks/catalog'
import { MAPPED_TOOLS } from '@shared/tweaks/tools-mapping'

/**
 * A missing key renders as the key itself, so the user sees
 * `tweaks.coreisolation.label` where a name belongs. These tests exist because
 * the catalogue is generated and the labels are generated separately: nothing
 * else would notice the two drifting apart.
 */

const enKeys = en as Record<string, string>
const esKeys = es as Record<string, string>

describe('optimizer translations', () => {
  it('has an English label for every tweak in the catalogue', () => {
    const missing = ALL_TWEAKS.filter((t) => !enKeys[t.labelKey]).map((t) => t.id)
    expect(missing).toEqual([])
  })

  it('has a Spanish label for every tweak in the catalogue', () => {
    const missing = ALL_TWEAKS.filter((t) => !esKeys[t.labelKey]).map((t) => t.id)
    expect(missing).toEqual([])
  })

  it('has a label and a reason for every tool mapped to an existing page', () => {
    for (const tool of MAPPED_TOOLS) {
      expect(enKeys[tool.labelKey], tool.v101Id).toBeTruthy()
      expect(enKeys[tool.reasonKey], tool.v101Id).toBeTruthy()
      expect(esKeys[tool.labelKey], tool.v101Id).toBeTruthy()
    }
  })

  it('resolves the description key of every tweak that declares one', () => {
    for (const tweak of ALL_TWEAKS) {
      if (!tweak.descriptionKey) continue
      expect(enKeys[tweak.descriptionKey], tweak.id).toBeTruthy()
    }
  })

  it('translates every page string, not only the tweak names', () => {
    const pageKeys = Object.keys(enKeys).filter((k) => !k.startsWith('tweaks.'))
    const missing = pageKeys.filter((k) => !esKeys[k])
    expect(missing).toEqual([])
  })

  /**
   * A label that is still the English string in a non-English file is a sign the
   * generator fell through to the wrong locale, which is easy to miss by eye.
   */
  it('actually translates the tweak names into Spanish', () => {
    const translated = ALL_TWEAKS.filter((t) => esKeys[t.labelKey] !== enKeys[t.labelKey])
    // Not all of them differ — "Cloudflare DNS" is the same in both — but the
    // overwhelming majority must.
    expect(translated.length).toBeGreaterThan(ALL_TWEAKS.length * 0.8)
  })

  /**
   * i18next 26 resolves plurals with `_one` and `_other`. `_plural` is the v20
   * spelling and silently resolves to nothing, so every count renders the
   * singular — "51 tweak selected". Nothing fails; it just reads wrong, which is
   * why it needs a test rather than a review.
   */
  it('uses the plural suffix this i18next version understands', () => {
    for (const keys of [enKeys, esKeys]) {
      expect(Object.keys(keys).filter((k) => k.endsWith('_plural'))).toEqual([])
    }
  })

  it('gives every counted string both a singular and a plural form', () => {
    for (const key of Object.keys(enKeys)) {
      if (!key.endsWith('_other')) continue
      const base = key.slice(0, -'_other'.length)
      expect(enKeys[base], `${base} (singular)`).toBeTruthy()
      expect(esKeys[key], `${key} (es)`).toBeTruthy()
    }
  })

  it('leaves no interpolation placeholder untranslated', () => {
    for (const [key, value] of Object.entries(enKeys)) {
      if (!value.includes('{{')) continue
      const placeholders = value.match(/\{\{(\w+)\}\}/g) ?? []
      for (const placeholder of placeholders) {
        expect(esKeys[key] ?? '', `${key} ${placeholder}`).toContain(placeholder)
      }
    }
  })
})
