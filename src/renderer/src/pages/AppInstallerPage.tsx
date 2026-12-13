import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Loader2,
  Package,
  Search,
  X,
  XCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorAlert } from '@/components/shared/ErrorAlert'
import { cn } from '@/lib/utils'
import { usePlatform } from '@/hooks/usePlatform'
import { APP_CATALOG, type AppCategory, type CatalogApp } from '@shared/tweaks/apps-catalog'
import type { InstallManager, InstallManagerAvailability, InstallProgress } from '@shared/types'

/**
 * Category order on screen. Not alphabetical: drivers first because a fresh
 * machine needs them before anything else, then the things people reach for
 * next. The catalogue's own order is generation order, which is arbitrary.
 */
const CATEGORY_ORDER: AppCategory[] = [
  'drivers',
  'browsers',
  'communication',
  'media',
  'documents',
  'compression',
  'utilities',
  'security',
  'gaming',
  'imaging',
  'developers',
  'pro-tools',
  'microsoft-tools'
]

const MANAGER_OPTIONS: { id: InstallManager | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'winget', label: 'winget' },
  { id: 'choco', label: 'Chocolatey' }
]

/** Apps grouped by category, in CATEGORY_ORDER. Built once per filter pass. */
function groupByCategory(apps: CatalogApp[]): [AppCategory, CatalogApp[]][] {
  const groups = new Map<AppCategory, CatalogApp[]>()
  for (const app of apps) {
    const list = groups.get(app.category)
    if (list) list.push(app)
    else groups.set(app.category, [app])
  }
  return CATEGORY_ORDER.filter((c) => groups.has(c)).map((c) => [c, groups.get(c)!])
}

/**
 * Can this app be installed with the manager the user picked, and with what is
 * actually on the machine? Mirrors `resolveInstallPlan` in the main process so
 * the row can be greyed out before the user selects it — the main process
 * still decides for real, this only avoids offering what will be skipped.
 */
function installableWith(
  app: CatalogApp,
  preference: InstallManager | 'auto',
  available: InstallManagerAvailability | null
): InstallManager | null {
  const order: InstallManager[] =
    preference === 'auto' ? ['winget', 'choco'] : [preference as InstallManager]
  for (const manager of order) {
    const packageId = manager === 'winget' ? app.winget : app.choco
    if (!packageId) continue
    // Before detection finishes, assume a manager that has a package will work:
    // greying the whole catalogue out for a second reads as "nothing is here".
    if (available && !available[manager]) continue
    return manager
  }
  return null
}

export function AppInstallerPage() {
  const { t } = useTranslation('updates')
  const { platform } = usePlatform()
  const isWindows = platform === 'win32'

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<AppCategory | 'all'>('all')
  const [preference, setPreference] = useState<InstallManager | 'auto'>('auto')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [collapsed, setCollapsed] = useState<Set<AppCategory>>(new Set())
  const [available, setAvailable] = useState<InstallManagerAvailability | null>(null)
  const [installing, setInstalling] = useState(false)
  const [progress, setProgress] = useState<InstallProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Guards the async detect: the page can unmount while it is in flight.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!isWindows) return
    window.kudu
      ?.appInstallManagers?.()
      .then((result) => {
        if (mounted.current) setAvailable(result)
      })
      .catch(() => {
        // Detection failing is not an error worth a banner: every row stays
        // enabled and the install itself will say what went wrong.
        if (mounted.current) setAvailable(null)
      })
  }, [isWindows])

  useEffect(() => {
    const off = window.kudu?.onAppInstallProgress?.((data) => setProgress(data))
    return off
  }, [])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return APP_CATALOG.filter((app) => {
      if (category !== 'all' && app.category !== category) return false
      if (!needle) return true
      // Match the package ids too: someone who knows "Brave.Brave" should find it.
      return (
        app.name.toLowerCase().includes(needle) ||
        app.id.toLowerCase().includes(needle) ||
        app.winget?.toLowerCase().includes(needle) ||
        app.choco?.toLowerCase().includes(needle)
      )
    })
  }, [query, category])

  const groups = useMemo(() => groupByCategory(filtered), [filtered])

  /** Selected apps that this manager choice can actually install. */
  const installableSelection = useMemo(() => {
    const ids: string[] = []
    for (const app of APP_CATALOG) {
      if (!selected.has(app.id)) continue
      if (installableWith(app, preference, available)) ids.push(app.id)
    }
    return ids
  }, [selected, preference, available])

  const blockedCount = selected.size - installableSelection.length

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleCategory = useCallback((cat: AppCategory) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }, [])

  const clearSelection = useCallback(() => setSelected(new Set()), [])

  const install = useCallback(async () => {
    if (installableSelection.length === 0 || installing) return
    setInstalling(true)
    setError(null)
    setProgress(null)
    try {
      const result = await window.kudu.appInstallRun(installableSelection, preference)
      if (result.failed === 0) {
        toast.success(t('appInstaller.installedToast', { count: result.succeeded }))
        setSelected(new Set())
      } else {
        toast.error(
          t('appInstaller.partialToast', {
            succeeded: result.succeeded,
            failed: result.failed
          })
        )
        // Keep the ones that failed selected so a retry is one click.
        const failedIds = new Set(result.errors.map((e) => e.appId))
        setSelected(failedIds)
        setError(
          result.errors
            .slice(0, 3)
            .map((e) => `${e.name}: ${e.reason}`)
            .join(' · ')
        )
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      toast.error(t('appInstaller.failedToast'))
    } finally {
      setInstalling(false)
      setProgress(null)
    }
  }, [installableSelection, preference, installing, t])

  if (!isWindows) {
    return (
      <div className="feature-page mx-auto max-w-[1320px]">
        <PageHeader title={t('appInstaller.pageTitle')} description={t('appInstaller.subtitle')} />
        <EmptyState
          icon={Package}
          title={t('appInstaller.windowsOnlyTitle')}
          description={t('appInstaller.windowsOnlyDescription')}
        />
      </div>
    )
  }

  const noManager = available !== null && !available.winget && !available.choco

  return (
    <div className="feature-page mx-auto max-w-[1320px]">
      <PageHeader
        title={t('appInstaller.pageTitle')}
        description={t('appInstaller.subtitle')}
        action={
          <button
            onClick={install}
            disabled={installableSelection.length === 0 || installing}
            className={cn(
              'flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              installableSelection.length > 0 && !installing && 'pulse-primary-action'
            )}
            style={
              installableSelection.length === 0 || installing
                ? {
                    background: 'var(--bg-subtle-2)',
                    color: 'var(--text-dim)',
                    border: '1px solid var(--border-default)'
                  }
                : undefined
            }
          >
            {installing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {t('appInstaller.installSelected', { count: installableSelection.length })}
          </button>
        }
      />

      {noManager && (
        <div
          className="mb-4 flex items-start gap-3 rounded-2xl px-5 py-4"
          style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
        >
          <Package
            className="mt-0.5 h-5 w-5 shrink-0"
            style={{ color: 'var(--warning)' }}
            strokeWidth={2}
          />
          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {t('appInstaller.noManagerWarning')}
          </p>
        </div>
      )}

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {/* Controls */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('appInstaller.searchPlaceholder')}
            aria-label={t('appInstaller.searchPlaceholder')}
            className="w-full rounded-xl py-2.5 pl-9 pr-3 text-[13px] outline-none"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-default)',
              color: 'var(--text-primary)'
            }}
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as AppCategory | 'all')}
          aria-label={t('appInstaller.categoryLabel')}
          className="rounded-xl px-3 py-2.5 text-[13px] outline-none"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-default)',
            color: 'var(--text-secondary)'
          }}
        >
          <option value="all">{t('appInstaller.allCategories')}</option>
          {CATEGORY_ORDER.map((c) => (
            <option key={c} value={c}>
              {t(`appInstaller.categories.${c}`)}
            </option>
          ))}
        </select>

        {/* Manager choice. "Auto" is the default and what most people want:
            it prefers winget and falls back per app. */}
        <div
          className="flex rounded-xl p-0.5"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}
        >
          {MANAGER_OPTIONS.map((opt) => {
            const unavailable =
              opt.id !== 'auto' && available !== null && !available[opt.id as InstallManager]
            return (
              <button
                key={opt.id}
                onClick={() => setPreference(opt.id)}
                disabled={unavailable}
                title={unavailable ? t('appInstaller.managerNotInstalled') : undefined}
                className="rounded-lg px-3 py-2 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  background: preference === opt.id ? 'var(--bg-hover)' : 'transparent',
                  color: preference === opt.id ? 'var(--text-primary)' : 'var(--text-muted)'
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        {selected.size > 0 && (
          <button
            onClick={clearSelection}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-medium transition-colors"
            style={{ color: 'var(--text-muted)', border: '1px solid var(--border-default)' }}
          >
            <X className="h-3.5 w-3.5" />
            {t('appInstaller.clearSelection', { count: selected.size })}
          </button>
        )}
      </div>

      {/* Progress */}
      {installing && progress && (
        <div
          className="mb-4 rounded-2xl px-5 py-4"
          style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
        >
          <div className="mb-2 flex items-center justify-between text-[13px]">
            <span style={{ color: 'var(--text-primary)' }}>
              {t('appInstaller.installingApp', { name: progress.currentApp })}
            </span>
            <span style={{ color: 'var(--text-muted)' }}>
              {progress.current} / {progress.total}
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ background: 'var(--bg-subtle-2)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progress.percent}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>
      )}

      {blockedCount > 0 && (
        <p className="mb-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {t('appInstaller.blockedNotice', { count: blockedCount })}
        </p>
      )}

      {/* Catalogue */}
      {groups.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t('appInstaller.noResultsTitle')}
          description={t('appInstaller.noResultsDescription', { query: query.trim() })}
          action={
            // The search and the category narrow independently, so an empty
            // catalogue is often the category, not the words typed. Clearing
            // both is the one move that always brings the 350 apps back.
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setCategory('all')
              }}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle-2)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              {t('appInstaller.clearFilters')}
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {groups.map(([cat, apps]) => {
            const isCollapsed = collapsed.has(cat)
            const selectedHere = apps.filter((a) => selected.has(a.id)).length
            return (
              <div
                key={cat}
                className="overflow-hidden rounded-2xl"
                style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
              >
                <button
                  onClick={() => toggleCategory(cat)}
                  aria-expanded={!isCollapsed}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors"
                >
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform',
                      isCollapsed && '-rotate-90'
                    )}
                    style={{ color: 'var(--text-muted)' }}
                    strokeWidth={2}
                  />
                  <span className="text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>
                    {t(`appInstaller.categories.${cat}`)}
                  </span>
                  <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {t('appInstaller.appCount', { count: apps.length })}
                  </span>
                  {selectedHere > 0 && (
                    <span
                      className="ml-auto rounded-full px-2.5 py-1 text-[11px] font-medium"
                      style={{ background: 'var(--bg-hover)', color: 'var(--text-secondary)' }}
                    >
                      {t('appInstaller.selectedCount', { count: selectedHere })}
                    </span>
                  )}
                </button>

                {!isCollapsed && (
                  <div className="grid grid-cols-1 gap-1 px-3 pb-3 sm:grid-cols-2 xl:grid-cols-3">
                    {apps.map((app) => {
                      const manager = installableWith(app, preference, available)
                      const isSelected = selected.has(app.id)
                      return (
                        <button
                          key={app.id}
                          onClick={() => manager && toggle(app.id)}
                          disabled={!manager}
                          title={
                            manager
                              ? manager === 'winget'
                                ? app.winget
                                : app.choco
                              : t('appInstaller.notAvailableHere')
                          }
                          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          style={{
                            background: isSelected ? 'var(--bg-hover)' : 'transparent',
                            border: `1px solid ${isSelected ? 'var(--border-strong)' : 'transparent'}`
                          }}
                        >
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                            style={{
                              background: isSelected ? 'var(--accent)' : 'var(--bg-subtle-2)',
                              border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border-default)'}`
                            }}
                          >
                            {isSelected && (
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                style={{ color: 'var(--text-on-accent)' }}
                                strokeWidth={2.5}
                              />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className="block truncate text-[13px] font-medium"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {app.name}
                            </span>
                            <span
                              className="block truncate text-[11px]"
                              style={{ color: 'var(--text-dim)' }}
                            >
                              {manager ?? t('appInstaller.notAvailableHere')}
                            </span>
                          </span>
                          {!manager && (
                            <XCircle
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: 'var(--text-dim)' }}
                              strokeWidth={2}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
