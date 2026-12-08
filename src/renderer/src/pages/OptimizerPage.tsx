import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ExternalLink, Loader2, RefreshCw, Search, Shield, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { ErrorAlert } from '@/components/shared/ErrorAlert'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { LicensePanel } from '@/components/tweaks/LicensePanel'
import { TweakRow } from '@/components/tweaks/TweakRow'
import { RiskBadge } from '@/components/tweaks/RiskBadge'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import {
  selectionSummary,
  useTweaksStore,
  visibleTweaks,
  type GroupFilter,
  type StateFilter
} from '@/stores/tweaks-store'
import type { TweakGroup, TweakRisk } from '@shared/tweaks/types'

/**
 * The Optimizer — the 120 tweaks ported from redrum-optimizer-v1.0.1.
 *
 * Shaped around the three things the original could not do. It reads the
 * machine's real state before showing anything, it says what each tweak will
 * change and how risky it is, and it reports per-tweak results afterwards
 * instead of launching a detached PowerShell window and hoping.
 *
 * The confirmation is built from the engine's own plan, fetched over IPC, rather
 * than from what this page thinks the selection implies — so what the user
 * approves is what will actually run, including the order and whether a restore
 * point is coming.
 */

const GROUPS: GroupFilter[] = [
  'all',
  'debloat',
  'privacy',
  'telemetry',
  'performance',
  'gaming',
  'misc',
  'tools'
]

const RISKS: TweakRisk[] = ['low', 'medium', 'high', 'irreversible']

type Plan = Awaited<ReturnType<typeof api.tweaksPlan>>

export function OptimizerPage() {
  const { t } = useTranslation('optimizer')
  const navigate = useNavigate()
  const store = useTweaksStore

  const tweaks = useTweaksStore((s) => s.tweaks)
  const states = useTweaksStore((s) => s.states)
  const mappedTools = useTweaksStore((s) => s.mappedTools)
  const elevated = useTweaksStore((s) => s.elevated)
  const loading = useTweaksStore((s) => s.loading)
  const scanning = useTweaksStore((s) => s.scanning)
  const applying = useTweaksStore((s) => s.applying)
  const progress = useTweaksStore((s) => s.progress)
  const result = useTweaksStore((s) => s.result)
  const error = useTweaksStore((s) => s.error)
  const selected = useTweaksStore((s) => s.selected)
  const group = useTweaksStore((s) => s.group)
  const stateFilter = useTweaksStore((s) => s.stateFilter)
  const search = useTweaksStore((s) => s.search)
  const risks = useTweaksStore((s) => s.risks)

  const [plan, setPlan] = useState<Plan | null>(null)

  const visible = useMemo(
    () => visibleTweaks({ tweaks, states, group, stateFilter, search, risks }),
    [tweaks, states, group, stateFilter, search, risks]
  )
  const summary = useMemo(() => selectionSummary(tweaks, selected), [tweaks, selected])

  useEffect(() => {
    const cleanup = api.onTweaksProgress((data) => store.getState().setProgress(data))
    return cleanup
  }, [store])

  const scan = useCallback(async () => {
    store.getState().setScanning(true)
    try {
      store.getState().setStates(await api.tweaksScan())
    } catch (err) {
      // A failed scan leaves every state unknown, which the rows render as such.
      // It must not block the page: the catalogue is still usable.
      store.getState().setError(err instanceof Error ? err.message : String(err))
    } finally {
      store.getState().setScanning(false)
    }
  }, [store])

  /** Catalogue first, then the scan — the list is useful before the states land. */
  const load = useCallback(async () => {
    store.getState().setLoading(true)
    store.getState().setError(null)
    try {
      store.getState().setCatalogue(await api.tweaksList())
    } catch (err) {
      store.getState().setError(err instanceof Error ? err.message : String(err))
      return
    } finally {
      store.getState().setLoading(false)
    }
    await scan()
  }, [store, scan])

  useEffect(() => {
    if (!useTweaksStore.getState().tweaks.length) void load()
  }, [load])

  const applyPreset = useCallback(
    async (name: 'basic' | 'strict' | 'extreme') => {
      try {
        const resolved = await api.tweaksPreset(name)
        store.getState().select(resolved.ids)
        /**
         * The dropped ids are reported, not swallowed. v1.0.1's presets applied
         * everything in them silently, including uninstalling the Store from
         * "Extreme"; here the user is told what the preset asked for and this app
         * declined to decide on their behalf.
         */
        if (resolved.dropped.length) {
          toast.info(
            t('preset.applied', { name: t(`preset.${name}`), count: resolved.ids.length }),
            {
              description: t('preset.dropped', { count: resolved.dropped.length })
            }
          )
        } else {
          toast.success(
            t('preset.applied', { name: t(`preset.${name}`), count: resolved.ids.length })
          )
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err))
      }
    },
    [store, t]
  )

  /** Fetches the engine's plan, which is what the confirmation is built from. */
  const review = useCallback(async () => {
    try {
      setPlan(await api.tweaksPlan([...selected]))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    }
  }, [selected])

  const apply = useCallback(async () => {
    const ids = plan?.order ?? [...selected]
    setPlan(null)
    store.getState().setApplying(true)
    store.getState().setResult(null)
    store.getState().setProgress(null)
    try {
      const outcome = await api.tweaksApply(ids, plan?.restorePoint)
      store.getState().setResult(outcome)
      const failed = outcome.outcomes.filter((o) => o.status === 'failed').length
      const applied = outcome.outcomes.filter((o) => o.status === 'applied').length
      if (failed) toast.warning(t('apply.partial', { applied, failed }))
      else toast.success(t('apply.done', { count: applied }))
      if (outcome.rebootRequired) toast.info(t('apply.rebootRequired'))
      // The states are stale the moment anything was written.
      await scan()
    } catch (err) {
      store.getState().setError(err instanceof Error ? err.message : String(err))
    } finally {
      store.getState().setApplying(false)
      store.getState().setProgress(null)
    }
  }, [plan, selected, store, t, scan])

  const failedOutcomes = result?.outcomes.filter((o) => o.status === 'failed') ?? []
  const skippedOutcomes = result?.outcomes.filter((o) => o.status === 'skipped') ?? []

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('title')} description={t('description', { count: tweaks.length })} />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
        {error && <ErrorAlert message={error} onDismiss={() => store.getState().setError(null)} />}

        {/*
          Elevation is stated once, at the top, rather than repeated on sixty
          rows. The rows still mark themselves as blocked, but the reason and the
          fix belong here.
        */}
        {!elevated && tweaks.some((x) => x.requiresAdmin) && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2.5">
            <Shield size={15} className="mt-0.5 shrink-0 text-amber-500" aria-hidden />
            <p className="text-xs text-amber-200/80">{t('notElevated')}</p>
          </div>
        )}

        <LicensePanel />

        {/* ── Presets ───────────────────────────────────────────────── */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
          <h2 className="mb-1 text-sm font-medium text-zinc-300">{t('preset.title')}</h2>
          <p className="mb-3 text-xs text-zinc-400">{t('preset.description')}</p>
          <div className="flex flex-wrap gap-2">
            {(['basic', 'strict', 'extreme'] as const).map((name) => (
              <button
                key={name}
                type="button"
                disabled={applying || loading}
                onClick={() => void applyPreset(name)}
                className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50"
              >
                {t(`preset.${name}`)}
              </button>
            ))}
            {selected.size > 0 && (
              <button
                type="button"
                onClick={() => store.getState().clearSelection()}
                className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500 transition-colors hover:text-zinc-300"
              >
                <X size={12} aria-hidden />
                {t('clearSelection')}
              </button>
            )}
          </div>
        </section>

        {/* ── Filters ───────────────────────────────────────────────── */}
        <div className="space-y-2">
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => store.getState().setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900/40 py-2 pl-9 pr-3 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {GROUPS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => store.getState().setGroup(value)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs transition-colors',
                  group === value
                    ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 text-zinc-500 hover:text-zinc-300'
                )}
              >
                {value === 'all' ? t('group.all') : t(`group.${value as TweakGroup}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              {(['all', 'not-applied', 'applied'] as StateFilter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => store.getState().setStateFilter(value)}
                  className={cn(
                    'rounded-md px-2 py-1 text-xs transition-colors',
                    stateFilter === value
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  )}
                >
                  {t(`stateFilter.${value}`)}
                </button>
              ))}
            </div>

            {/* Risk is a filter, not just a label: "show me nothing irreversible"
                is the first thing a cautious user wants to say. */}
            <div className="flex items-center gap-1.5">
              {RISKS.map((risk) => (
                <button
                  key={risk}
                  type="button"
                  onClick={() => store.getState().toggleRisk(risk)}
                  className={cn('transition-opacity', risks.has(risk) ? '' : 'opacity-30')}
                  aria-pressed={risks.has(risk)}
                >
                  <RiskBadge risk={risk} />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void scan()}
              disabled={scanning || applying}
              className="ml-auto inline-flex items-center gap-1.5 text-xs text-zinc-500 transition-colors hover:text-zinc-300 disabled:opacity-50"
            >
              <RefreshCw size={12} className={cn(scanning && 'animate-spin')} aria-hidden />
              {scanning ? t('scanning') : t('rescan')}
            </button>
          </div>
        </div>

        {/* ── The list ──────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center justify-center py-12 text-zinc-600">
            <Loader2 size={20} className="animate-spin" aria-hidden />
          </div>
        ) : visible.length === 0 ? (
          <EmptyState icon={Search} title={t('empty.title')} description={t('empty.description')} />
        ) : (
          <div className="space-y-1.5">
            {visible.map((tweak) => (
              <TweakRow
                key={tweak.id}
                tweak={tweak}
                state={states.get(tweak.id)}
                selected={selected.has(tweak.id)}
                onToggle={(id) => store.getState().toggle(id)}
                blocked={!elevated && tweak.requiresAdmin}
              />
            ))}
          </div>
        )}

        {/*
          The v1.0.1 ids that are features elsewhere in this app. Shown rather
          than hidden: someone looking for "SFC" in the Optimizer should be told
          where it lives, not left to conclude it was dropped.
        */}
        {group === 'tools' && mappedTools.length > 0 && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
            <h2 className="mb-1 text-sm font-medium text-zinc-300">{t('mapped.title')}</h2>
            <p className="mb-3 text-xs text-zinc-400">{t('mapped.description')}</p>
            <div className="space-y-1.5">
              {mappedTools.map((tool) => (
                <button
                  key={tool.v101Id}
                  type="button"
                  onClick={() => navigate(tool.route)}
                  className="flex w-full items-center gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/20 px-3 py-2 text-left transition-colors hover:bg-zinc-900/60"
                >
                  <ExternalLink size={14} className="shrink-0 text-zinc-600" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-zinc-200">{t(tool.labelKey)}</p>
                    <p className="truncate text-xs text-zinc-400">{t(tool.reasonKey)}</p>
                  </div>
                  <ArrowRight size={14} className="shrink-0 text-zinc-600" aria-hidden />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ── Results ───────────────────────────────────────────────── */}
        {result && (failedOutcomes.length > 0 || skippedOutcomes.length > 0) && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
            <h2 className="mb-2 text-sm font-medium text-zinc-300">{t('result.title')}</h2>
            {result.restorePoint.attempted && (
              <p className="mb-2 text-xs text-zinc-400">
                {result.restorePoint.created
                  ? t('result.restorePointCreated')
                  : t('result.restorePointFailed', { error: result.restorePoint.error ?? '' })}
              </p>
            )}
            <ul className="space-y-1">
              {[...failedOutcomes, ...skippedOutcomes].map((outcome) => (
                <li key={outcome.id} className="text-xs">
                  <span className="text-zinc-300">{outcome.id}</span>
                  <span className="text-zinc-400">
                    {' — '}
                    {t(`result.${outcome.status}`, {
                      applied: outcome.actionsApplied,
                      total: outcome.actionsTotal
                    })}
                  </span>
                  {outcome.error && <p className="mt-0.5 text-zinc-400">{outcome.error}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* ── Apply bar ───────────────────────────────────────────────── */}
      {(summary.count > 0 || applying) && (
        <div className="shrink-0 border-t border-zinc-800 bg-zinc-950/80 px-6 py-3 backdrop-blur">
          {applying && progress ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300">
                  {t('apply.progress', {
                    tweak: progress.tweak,
                    tweaks: progress.tweaks,
                    id: progress.tweakId
                  })}
                </span>
                <span className="text-zinc-400">
                  {progress.action}/{progress.actions}
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-zinc-400 transition-all"
                  style={{ width: `${(progress.tweak / progress.tweaks) * 100}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-zinc-200">
                  {t('selectedCount', { count: summary.count })}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  {RISKS.filter((r) => summary.byRisk[r] > 0).map((risk) => (
                    <span key={risk} className="inline-flex items-center gap-1">
                      <RiskBadge risk={risk} compact />
                      {summary.byRisk[risk]}
                    </span>
                  ))}
                  {summary.needsReboot && <span>{t('apply.willNeedReboot')}</span>}
                </div>
              </div>
              <button
                type="button"
                disabled={applying}
                onClick={() => void review()}
                className="shrink-0 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 transition-colors hover:bg-white disabled:opacity-50"
              >
                {applying ? <Loader2 size={15} className="animate-spin" /> : t('apply.button')}
              </button>
            </div>
          )}
        </div>
      )}

      {/*
        The confirmation describes the engine's plan, not the page's guess at it:
        the restore point, the reboot, anything blocked for elevation and any
        conflict all come from the same code that is about to run.
      */}
      <ConfirmDialog
        open={plan !== null}
        onCancel={() => setPlan(null)}
        onConfirm={() => void apply()}
        title={t('confirm.title', { count: plan?.order.length ?? 0 })}
        description={
          plan?.conflicts.length
            ? t('confirm.conflict', { ids: plan.conflicts[0].ids.join(', ') })
            : [
                plan?.restorePoint ? t('confirm.restorePoint') : t('confirm.noRestorePoint'),
                plan?.rebootAfter ? t('confirm.reboot') : '',
                plan?.blockedForElevation.length
                  ? t('confirm.blocked', { count: plan.blockedForElevation.length })
                  : ''
              ]
                .filter(Boolean)
                .join(' ')
        }
        variant={
          plan && (plan.risks.irreversible > 0 || plan.risks.high > 0) ? 'danger' : 'warning'
        }
        details={plan?.order.join(', ')}
        confirmLabel={t('confirm.confirmLabel')}
      />
    </div>
  )
}
