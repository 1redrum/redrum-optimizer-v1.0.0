import { beforeEach, describe, expect, it } from 'vitest'
import { selectionSummary, useTweaksStore, visibleTweaks } from './tweaks-store'
import type { Tweak, TweakRisk, TweakState } from '@shared/tweaks/types'

const tweak = (id: string, overrides: Partial<Tweak> = {}): Tweak => ({
  id,
  group: 'misc',
  risk: 'low',
  labelKey: `tweaks.${id}.label`,
  requiresAdmin: false,
  requiresReboot: false,
  excludeFromPresets: false,
  changes: [`Set HKCU\\Software\\${id} = 1`],
  ...overrides
})

const base = {
  tweaks: [] as Tweak[],
  states: new Map<string, TweakState>(),
  group: 'all' as const,
  stateFilter: 'all' as const,
  search: '',
  risks: new Set<TweakRisk>(['low', 'medium', 'high', 'irreversible'])
}

describe('selection', () => {
  beforeEach(() => useTweaksStore.getState().reset())

  it('toggles an id on and off', () => {
    const store = useTweaksStore.getState()
    store.toggle('darkmode')
    expect(useTweaksStore.getState().selected.has('darkmode')).toBe(true)
    useTweaksStore.getState().toggle('darkmode')
    expect(useTweaksStore.getState().selected.has('darkmode')).toBe(false)
  })

  /**
   * A preset replaces the selection rather than adding to it. Adding would make
   * "Basic" mean "Basic plus whatever happened to be ticked", which is not what
   * the user asked for when they clicked a preset.
   */
  it('replaces the selection when a preset is applied', () => {
    useTweaksStore.getState().toggle('leftover')
    useTweaksStore.getState().select(['a', 'b'])
    expect([...useTweaksStore.getState().selected]).toEqual(['a', 'b'])
  })

  /**
   * Selection must survive a rescan. States and selection are separate maps
   * precisely so that re-reading the machine cannot wipe what the user ticked —
   * and a rescan happens automatically after every apply.
   */
  it('is untouched by a rescan', () => {
    useTweaksStore.getState().toggle('darkmode')
    useTweaksStore.getState().setStates([{ id: 'darkmode', applied: true }])
    expect(useTweaksStore.getState().selected.has('darkmode')).toBe(true)
  })

  it('indexes the scanned states by id', () => {
    useTweaksStore.getState().setStates([
      { id: 'a', applied: true },
      { id: 'b', applied: false }
    ])
    expect(useTweaksStore.getState().states.get('a')?.applied).toBe(true)
    expect(useTweaksStore.getState().states.get('b')?.applied).toBe(false)
  })

  it('starts with every risk level visible', () => {
    expect(useTweaksStore.getState().risks.size).toBe(4)
  })

  it('toggles a risk level out and back in', () => {
    useTweaksStore.getState().toggleRisk('irreversible')
    expect(useTweaksStore.getState().risks.has('irreversible')).toBe(false)
    useTweaksStore.getState().toggleRisk('irreversible')
    expect(useTweaksStore.getState().risks.has('irreversible')).toBe(true)
  })
})

describe('filtering', () => {
  const tweaks = [
    tweak('darkmode', { group: 'misc', risk: 'low' }),
    tweak('coreisolation', { group: 'performance', risk: 'high' }),
    tweak('microsoftstore', { group: 'debloat', risk: 'irreversible' }),
    tweak('wsearch', {
      group: 'performance',
      risk: 'medium',
      changes: ['Set the WSearch service to disabled']
    })
  ]

  it('shows everything by default', () => {
    expect(visibleTweaks({ ...base, tweaks })).toHaveLength(4)
  })

  it('filters by group', () => {
    const result = visibleTweaks({ ...base, tweaks, group: 'performance' })
    expect(result.map((x) => x.id)).toEqual(['coreisolation', 'wsearch'])
  })

  it('filters by risk, so "nothing irreversible" is one click', () => {
    const risks = new Set<TweakRisk>(['low', 'medium'])
    const result = visibleTweaks({ ...base, tweaks, risks })
    expect(result.map((x) => x.id)).toEqual(['darkmode', 'wsearch'])
  })

  it('searches the id', () => {
    expect(visibleTweaks({ ...base, tweaks, search: 'store' }).map((x) => x.id)).toEqual([
      'microsoftstore'
    ])
  })

  /**
   * Searching the change descriptions is what makes the registry keys and
   * service names findable: someone worried about Windows Search types
   * "WSearch", not "wsearch" the tweak id.
   */
  it('searches the change descriptions too', () => {
    expect(visibleTweaks({ ...base, tweaks, search: 'WSearch service' }).map((x) => x.id)).toEqual([
      'wsearch'
    ])
  })

  it('searches case-insensitively and ignores surrounding space', () => {
    expect(visibleTweaks({ ...base, tweaks, search: '  DARKMODE ' })).toHaveLength(1)
  })

  it('filters by applied state', () => {
    const states = new Map<string, TweakState>([
      ['darkmode', { id: 'darkmode', applied: true }],
      ['wsearch', { id: 'wsearch', applied: false }]
    ])
    expect(visibleTweaks({ ...base, tweaks, states, stateFilter: 'applied' })).toHaveLength(1)
    expect(visibleTweaks({ ...base, tweaks, states, stateFilter: 'not-applied' })).toHaveLength(1)
  })

  /**
   * The important one. A tweak whose state could not be read matches neither
   * "applied" nor "not applied" — listing it under "not applied" would invite
   * the user to apply something that may already be applied, which is how a
   * value gets written twice with no idea whether the first write landed.
   */
  it('excludes an unknown state from both state filters', () => {
    const states = new Map<string, TweakState>([
      ['darkmode', { id: 'darkmode', applied: null, error: 'access denied' }]
    ])
    const onlyDark = [tweaks[0]]
    expect(visibleTweaks({ ...base, tweaks: onlyDark, states, stateFilter: 'applied' })).toEqual([])
    expect(
      visibleTweaks({ ...base, tweaks: onlyDark, states, stateFilter: 'not-applied' })
    ).toEqual([])
    // Still visible with no state filter, so it is never hidden outright.
    expect(visibleTweaks({ ...base, tweaks: onlyDark, states })).toHaveLength(1)
  })

  it('treats a tweak with no scanned state as unknown rather than not-applied', () => {
    expect(visibleTweaks({ ...base, tweaks: [tweaks[0]], stateFilter: 'not-applied' })).toEqual([])
  })

  it('combines filters', () => {
    const result = visibleTweaks({
      ...base,
      tweaks,
      group: 'performance',
      risks: new Set<TweakRisk>(['medium'])
    })
    expect(result.map((x) => x.id)).toEqual(['wsearch'])
  })
})

describe('selection summary', () => {
  const tweaks = [
    tweak('a', { risk: 'low' }),
    tweak('b', { risk: 'high', requiresAdmin: true }),
    tweak('c', { risk: 'irreversible', requiresReboot: true }),
    tweak('d', { risk: 'low' })
  ]

  it('counts only what is selected', () => {
    const summary = selectionSummary(tweaks, new Set(['a', 'b']))
    expect(summary.count).toBe(2)
    expect(summary.byRisk.low).toBe(1)
    expect(summary.byRisk.high).toBe(1)
    expect(summary.byRisk.irreversible).toBe(0)
  })

  it('reports a reboot or elevation if any selected tweak needs it', () => {
    expect(selectionSummary(tweaks, new Set(['a'])).needsReboot).toBe(false)
    expect(selectionSummary(tweaks, new Set(['a', 'c'])).needsReboot).toBe(true)
    expect(selectionSummary(tweaks, new Set(['a'])).needsAdmin).toBe(false)
    expect(selectionSummary(tweaks, new Set(['a', 'b'])).needsAdmin).toBe(true)
  })

  it('ignores a selected id that is not in the catalogue', () => {
    expect(selectionSummary(tweaks, new Set(['a', 'gone'])).count).toBe(1)
  })

  it('returns zeroes for an empty selection', () => {
    const summary = selectionSummary(tweaks, new Set())
    expect(summary.count).toBe(0)
    expect(summary.needsReboot).toBe(false)
  })
})
