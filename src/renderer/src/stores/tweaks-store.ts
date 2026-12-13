import { create } from 'zustand'
import type {
  Tweak,
  TweakApplyResult,
  TweakGroup,
  TweakProgress,
  TweakRisk,
  TweakState
} from '@shared/tweaks/types'
import type { MappedTool } from '@shared/tweaks/tools-mapping'

/**
 * State for the Optimizer page.
 *
 * Selection is a `Set` of ids rather than a `selected` flag on each tweak, which
 * is how the older stores in this app do it. The reason is the scan: a tweak's
 * state is re-read every time the page opens, and if selection lived on the
 * tweak objects every scan would either wipe what the user had ticked or have to
 * merge it back. Keeping them apart means a rescan never touches the selection.
 */

export type GroupFilter = 'all' | TweakGroup
export type StateFilter = 'all' | 'applied' | 'not-applied'

interface TweaksState {
  tweaks: Tweak[]
  /** Current machine state, by tweak id. Absent until the first scan returns. */
  states: Map<string, TweakState>
  /** v1.0.1 ids that resolve to a feature this app already has. */
  mappedTools: MappedTool[]
  /** The one v1.0.1 tweak not carried, with the reason. */
  omitted: Record<string, string>
  elevated: boolean

  loading: boolean
  scanning: boolean
  applying: boolean
  progress: TweakProgress | null
  result: TweakApplyResult | null
  error: string | null

  selected: Set<string>
  group: GroupFilter
  stateFilter: StateFilter
  search: string
  /** Risk levels the user has chosen to see. All of them by default. */
  risks: Set<TweakRisk>

  setCatalogue: (data: {
    tweaks: Tweak[]
    mappedTools: MappedTool[]
    omitted: Record<string, string>
    elevated: boolean
  }) => void
  setStates: (states: TweakState[]) => void
  setLoading: (loading: boolean) => void
  setScanning: (scanning: boolean) => void
  setApplying: (applying: boolean) => void
  setProgress: (progress: TweakProgress | null) => void
  setResult: (result: TweakApplyResult | null) => void
  setError: (error: string | null) => void

  setGroup: (group: GroupFilter) => void
  setStateFilter: (filter: StateFilter) => void
  setSearch: (search: string) => void
  toggleRisk: (risk: TweakRisk) => void
  /** Puts the four filters back to "show everything". Leaves the selection alone. */
  resetFilters: () => void

  toggle: (id: string) => void
  select: (ids: string[]) => void
  clearSelection: () => void
  reset: () => void
}

const ALL_RISKS: TweakRisk[] = ['low', 'medium', 'high', 'irreversible']

const initial = {
  tweaks: [] as Tweak[],
  states: new Map<string, TweakState>(),
  mappedTools: [] as MappedTool[],
  omitted: {} as Record<string, string>,
  elevated: false,
  loading: false,
  scanning: false,
  applying: false,
  progress: null,
  result: null,
  error: null,
  selected: new Set<string>(),
  group: 'all' as GroupFilter,
  stateFilter: 'all' as StateFilter,
  search: '',
  risks: new Set<TweakRisk>(ALL_RISKS)
}

export const useTweaksStore = create<TweaksState>((set) => ({
  ...initial,

  setCatalogue: ({ tweaks, mappedTools, omitted, elevated }) =>
    set({ tweaks, mappedTools, omitted, elevated }),
  setStates: (states) => set({ states: new Map(states.map((s) => [s.id, s])) }),
  setLoading: (loading) => set({ loading }),
  setScanning: (scanning) => set({ scanning }),
  setApplying: (applying) => set({ applying }),
  setProgress: (progress) => set({ progress }),
  setResult: (result) => set({ result }),
  setError: (error) => set({ error }),

  setGroup: (group) => set({ group }),
  setStateFilter: (stateFilter) => set({ stateFilter }),
  setSearch: (search) => set({ search }),
  toggleRisk: (risk) =>
    set((s) => {
      const risks = new Set(s.risks)
      if (risks.has(risk)) risks.delete(risk)
      else risks.add(risk)
      return { risks }
    }),
  /**
   * The empty list offers this, because four filters stack and the combination
   * that hides all 120 tweaks is not always obvious from looking at them. It
   * deliberately keeps `selected`: clearing a filter should not throw away the
   * tweaks the user already ticked.
   */
  resetFilters: () =>
    set({
      group: 'all',
      stateFilter: 'all',
      search: '',
      risks: new Set<TweakRisk>(ALL_RISKS)
    }),

  toggle: (id) =>
    set((s) => {
      const selected = new Set(s.selected)
      if (selected.has(id)) selected.delete(id)
      else selected.add(id)
      return { selected }
    }),
  /**
   * Replaces the selection outright — what applying a preset does. Adding to it
   * would make "Basic" mean "Basic plus whatever was already ticked", which is
   * not what a preset is.
   */
  select: (ids) => set({ selected: new Set(ids) }),
  clearSelection: () => set({ selected: new Set() }),
  reset: () =>
    set({ ...initial, states: new Map(), selected: new Set(), risks: new Set(ALL_RISKS) })
}))

/**
 * The tweaks the current filters leave visible.
 *
 * A plain function rather than a selector hook: it depends on five pieces of
 * state at once, and a zustand selector returning a new array on every render
 * would re-render the list even when nothing it cares about changed.
 */
export function visibleTweaks(state: {
  tweaks: Tweak[]
  states: Map<string, TweakState>
  group: GroupFilter
  stateFilter: StateFilter
  search: string
  risks: Set<TweakRisk>
}): Tweak[] {
  const needle = state.search.trim().toLowerCase()
  return state.tweaks.filter((tweak) => {
    if (state.group !== 'all' && tweak.group !== state.group) return false
    if (!state.risks.has(tweak.risk)) return false
    if (state.stateFilter !== 'all') {
      const applied = state.states.get(tweak.id)?.applied
      // Unknown state matches neither filter: claiming a tweak is "not applied"
      // when its state could not be read is how a user is talked into applying
      // something twice.
      if (state.stateFilter === 'applied' && applied !== true) return false
      if (state.stateFilter === 'not-applied' && applied !== false) return false
    }
    if (needle) {
      // Matched against the id and the change descriptions, which is where the
      // registry keys and service names live — searching "Defender" or
      // "SysMain" should find the tweak that touches it.
      const haystack = [tweak.id, ...tweak.changes].join(' ').toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    return true
  })
}

/** Counts for the summary line and the apply button. */
export function selectionSummary(
  tweaks: Tweak[],
  selected: Set<string>
): { count: number; byRisk: Record<TweakRisk, number>; needsReboot: boolean; needsAdmin: boolean } {
  const byRisk: Record<TweakRisk, number> = { low: 0, medium: 0, high: 0, irreversible: 0 }
  let needsReboot = false
  let needsAdmin = false
  let count = 0
  for (const tweak of tweaks) {
    if (!selected.has(tweak.id)) continue
    count += 1
    byRisk[tweak.risk] += 1
    if (tweak.requiresReboot) needsReboot = true
    if (tweak.requiresAdmin) needsAdmin = true
  }
  return { count, byRisk, needsReboot, needsAdmin }
}
