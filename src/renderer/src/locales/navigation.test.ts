import { readFileSync, readdirSync } from 'fs'
import { resolve } from 'path'
import { describe, expect, it } from 'vitest'
import { MAPPED_TOOLS } from '@shared/tweaks/tools-mapping'
import { pageExperiences } from '../components/layout/page-experiences'

/**
 * Routes are strings in four different files, so a page that is renamed or
 * removed leaves the others pointing at nothing. React Router answers an
 * unknown path with the catch-all redirect to Home, which looks like a stray
 * click rather than a broken link — two of these shipped unnoticed
 * (`/privacy-shield`, `/network-cleanup`).
 */
const routes = new Set(
  [...readFileSync(resolve('src/renderer/src/App.tsx'), 'utf8').matchAll(/<Route path="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((path) => path !== '*')
)

describe('routes', () => {
  it('has a page for every tool the Optimizer hands off to', () => {
    const broken = MAPPED_TOOLS.filter((tool) => !routes.has(tool.route)).map(
      (tool) => `${tool.v101Id} → ${tool.route}`
    )
    expect(broken).toEqual([])
  })

  it('describes every route, and describes no route that is gone', () => {
    const real = [...routes].filter((path) => !path.includes(':') && path !== '/')
    const navigable = real.filter(
      // Redirect-only aliases carry no page of their own.
      (path) => !['/hardening', '/updater'].includes(path)
    )
    expect(navigable.filter((path) => !pageExperiences[path])).toEqual([])
    expect(Object.keys(pageExperiences).filter((path) => !routes.has(path))).toEqual([])
  })
})

/**
 * i18next 26 resolves plurals with `_one` and `_other`. `_plural` is the v20
 * spelling: it resolves to nothing, so every count silently renders the
 * singular. Nothing fails, which is why it needs a test rather than a review.
 */
describe('plural suffixes', () => {
  const localesDir = resolve('src/renderer/src/locales')
  const locales = readdirSync(localesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)

  it('uses the spelling this i18next version understands, in every namespace', () => {
    const stale: string[] = []
    for (const locale of locales) {
      for (const file of readdirSync(resolve(localesDir, locale))) {
        const json = JSON.parse(readFileSync(resolve(localesDir, locale, file), 'utf8'))
        const walk = (node: unknown, path: string): void => {
          if (typeof node !== 'object' || node === null) return
          for (const [key, value] of Object.entries(node)) {
            if (key.endsWith('_plural')) stale.push(`${locale}/${file}: ${path}${key}`)
            walk(value, `${path}${key}.`)
          }
        }
        walk(json, '')
      }
    }
    expect(stale).toEqual([])
  })
})
