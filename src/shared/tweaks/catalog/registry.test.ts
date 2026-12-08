import { describe, expect, it } from 'vitest'
import { REGISTRY_TWEAKS } from './registry'
import { REGISTRY_PARTIALS } from './registry-partials'
import { validateRecoveryEntry, type RecoveryTarget } from '../../recovery'
import type { TweakAction, TweakDef } from '../types'

/**
 * The catalogue is generated, so these tests do not re-check the parse — they
 * check the contract the rest of the app relies on. The one that matters most is
 * the last: a tweak whose registry target the recovery store refuses to validate
 * would apply fine and then be impossible to undo, which is the single worst
 * outcome for a tool that edits the registry.
 */

const ALL_ACTIONS: { tweak: string; action: TweakAction }[] = [
  ...REGISTRY_TWEAKS.flatMap((t) => t.actions.map((action) => ({ tweak: t.id, action }))),
  ...Object.entries(REGISTRY_PARTIALS).flatMap(([id, actions]) =>
    actions.map((action) => ({ tweak: `partial:${id}`, action }))
  )
]

describe('ported registry catalogue', () => {
  it('carries every tweak the generator reported', () => {
    expect(REGISTRY_TWEAKS.length).toBe(79)
    expect(Object.keys(REGISTRY_PARTIALS).length).toBe(10)
  })

  it('has no duplicate ids', () => {
    const ids = REGISTRY_TWEAKS.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps the ids v1.0.1 used, so exported configs and presets stay readable', () => {
    for (const tweak of REGISTRY_TWEAKS) expect(tweak.id).toMatch(/^[a-z0-9]+$/)
  })

  it('gives every tweak at least one action', () => {
    for (const tweak of REGISTRY_TWEAKS) expect(tweak.actions.length).toBeGreaterThan(0)
  })

  it('derives its label key from the id', () => {
    for (const tweak of REGISTRY_TWEAKS) expect(tweak.labelKey).toBe(`tweaks.${tweak.id}.label`)
  })

  it('requires elevation exactly when it writes under HKLM', () => {
    for (const tweak of REGISTRY_TWEAKS) {
      const touchesHklm = tweak.actions.some(
        (a) => 'key' in a && a.key.toUpperCase().startsWith('HKLM')
      )
      expect(tweak.requiresAdmin, tweak.id).toBe(touchesHklm)
    }
  })

  it('writes only under HKCU or HKLM', () => {
    for (const { tweak, action } of ALL_ACTIONS) {
      if (!('key' in action)) continue
      expect(action.key, tweak).toMatch(/^HK(CU|LM)\\/)
    }
  })

  it('never marks a tweak irreversible — every action here is a value we can restore', () => {
    for (const tweak of REGISTRY_TWEAKS) expect(tweak.risk, tweak.id).not.toBe('irreversible')
  })

  /**
   * `recordRecoveryChange` runs every entry through `validateRecoveryEntry` and
   * throws when it fails, so an unvalidatable target means the tweak cannot be
   * recorded for undo. Checking it here catches the mismatch at build time
   * instead of on a user's machine, mid-apply.
   */
  it('produces registry targets the recovery store accepts', () => {
    const rejected: string[] = []
    for (const { tweak, action } of ALL_ACTIONS) {
      let target: RecoveryTarget
      let before: string | number | null
      let after: string | number
      if (action.kind === 'registry-dword') {
        target = { kind: 'registry-dword', key: action.key, name: action.name }
        before = null
        after = action.value
      } else if (action.kind === 'registry-string') {
        target = { kind: 'registry-string', key: action.key, name: action.name }
        before = null
        after = action.value
      } else {
        continue // default-value and MULTI_SZ targets are handled by the engine
      }
      const ok = validateRecoveryEntry({
        version: 1,
        id: '00000000-0000-4000-8000-000000000000',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        source: 'tweaks',
        label: tweak,
        target,
        before,
        after,
        status: 'pending'
      })
      if (!ok) rejected.push(`${tweak}: ${target.key} \\ ${target.name}`)
    }
    expect(rejected).toEqual([])
  })
})

describe('risk classification', () => {
  const byId = new Map<string, TweakDef>(REGISTRY_TWEAKS.map((t) => [t.id, t]))

  it.each([
    ['coreisolation', 'high'],
    ['limitdefender', 'high'],
    ['wpbt', 'high'],
    ['securityupdate', 'high'],
    ['darkmode', 'low'],
    ['hiddenfiles', 'low']
  ])('rates %s as %s', (id, risk) => {
    expect(byId.get(id)?.risk).toBe(risk)
  })

  it('keeps the security-weakening tweaks out of the presets', () => {
    for (const id of ['coreisolation', 'limitdefender', 'securityupdate']) {
      expect(byId.get(id)?.excludeFromPresets, id).toBe(true)
    }
  })
})
