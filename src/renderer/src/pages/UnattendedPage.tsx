import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, FileCode2, Loader2, Save, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorAlert } from '@/components/shared/ErrorAlert'
import { usePlatform } from '@/hooks/usePlatform'
import { useTweaksStore } from '@/stores/tweaks-store'
import type { OmittedTweak, TweakScript } from '@shared/tweaks/script'

/**
 * The switches, in the order they matter during an install: what Setup must get
 * past first, then what it must not ask, then what it must not do yet.
 */
const SWITCHES = [
  'bypassHardwareChecks',
  'bypassOnlineAccount',
  'hideOobeScreens',
  'deferUpdatesDuringSetup',
  'declineExpressSettings',
  'disableCloudContent'
] as const

type SwitchKey = (typeof SWITCHES)[number]

const DEFAULT_SWITCHES: Record<SwitchKey, boolean> = {
  bypassHardwareChecks: true,
  bypassOnlineAccount: true,
  hideOobeScreens: true,
  deferUpdatesDuringSetup: true,
  declineExpressSettings: true,
  disableCloudContent: true
}

export function UnattendedPage() {
  const { t } = useTranslation('optimizer')
  const { platform } = usePlatform()
  const isWindows = platform === 'win32'

  const tweaks = useTweaksStore((s) => s.tweaks)
  const selected = useTweaksStore((s) => s.selected)
  const setCatalogue = useTweaksStore((s) => s.setCatalogue)

  const [switches, setSwitches] = useState<Record<SwitchKey, boolean>>(DEFAULT_SWITCHES)
  const [preview, setPreview] = useState<TweakScript | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedPath, setSavedPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selectedIds = useMemo(() => [...selected], [selected])

  // The catalogue may not be loaded if the user came straight here, so the page
  // fetches it rather than showing an empty selection that is merely unloaded.
  useEffect(() => {
    if (!isWindows || tweaks.length > 0) return
    window.kudu
      ?.tweaksList?.()
      .then(setCatalogue)
      .catch(() => undefined)
  }, [isWindows, tweaks.length, setCatalogue])

  useEffect(() => {
    if (!isWindows) return
    let cancelled = false
    if (selectedIds.length === 0) {
      setPreview(null)
      return
    }
    window.kudu
      ?.tweaksUnattendScript?.(selectedIds)
      .then((result) => {
        if (!cancelled) setPreview(result)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [isWindows, selectedIds])

  const nameFor = useCallback(
    (id: string) => {
      const tweak = tweaks.find((x) => x.id === id)
      return tweak ? t(tweak.labelKey, { defaultValue: id }) : id
    },
    [tweaks, t]
  )

  const toggleSwitch = useCallback((key: SwitchKey) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const save = useCallback(async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const result = await window.kudu.tweaksUnattendSave({
        ...switches,
        tweakIds: selectedIds
      })
      // Null means the user closed the dialog — not a failure, and not worth a
      // toast either.
      if (result) {
        setSavedPath(result.path)
        toast.success(t('unattended.savedToast'))
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      toast.error(t('unattended.failedToast'))
    } finally {
      setSaving(false)
    }
  }, [saving, switches, selectedIds, t])

  if (!isWindows) {
    return (
      <div className="feature-page mx-auto max-w-[1100px]">
        <PageHeader title={t('unattended.pageTitle')} description={t('unattended.subtitle')} />
        <EmptyState
          icon={FileCode2}
          title={t('unattended.windowsOnlyTitle')}
          description={t('unattended.windowsOnlyDescription')}
        />
      </div>
    )
  }

  const omitted: OmittedTweak[] = preview?.omitted ?? []

  return (
    <div className="feature-page mx-auto max-w-[1100px]">
      <PageHeader
        title={t('unattended.pageTitle')}
        description={t('unattended.subtitle')}
        action={
          <button
            onClick={save}
            disabled={saving}
            className="pulse-primary-action flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {t('unattended.save')}
          </button>
        }
      />

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {/* What this page cannot undo. Stated once, up front, because it is the
          one thing that differs from everything else the app does. */}
      <div
        className="mb-4 flex items-start gap-3 rounded-2xl px-5 py-4"
        style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
      >
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0"
          style={{ color: 'var(--warning)' }}
          strokeWidth={2}
        />
        <div>
          <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('unattended.oneWayTitle')}
          </p>
          <p
            className="mt-1 text-[13px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('unattended.oneWayBody')}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Setup switches */}
        <section
          className="rounded-2xl p-5"
          style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
        >
          <h2 className="mb-1 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>
            {t('unattended.setupTitle')}
          </h2>
          <p className="mb-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {t('unattended.setupDescription')}
          </p>
          <div className="space-y-1">
            {SWITCHES.map((key) => (
              <button
                key={key}
                onClick={() => toggleSwitch(key)}
                aria-pressed={switches[key]}
                className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
                style={{
                  background: switches[key] ? 'var(--bg-hover)' : 'transparent',
                  border: `1px solid ${switches[key] ? 'var(--border-strong)' : 'transparent'}`
                }}
              >
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                  style={{
                    background: switches[key] ? 'var(--accent)' : 'var(--bg-subtle-2)',
                    border: `1px solid ${switches[key] ? 'var(--accent)' : 'var(--border-default)'}`
                  }}
                >
                  {switches[key] && (
                    <Check
                      className="h-3.5 w-3.5"
                      style={{ color: 'var(--text-on-accent)' }}
                      strokeWidth={3}
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span
                    className="block text-[13px] font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {t(`unattended.switches.${key}.label`)}
                  </span>
                  <span
                    className="mt-0.5 block text-[12px] leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {t(`unattended.switches.${key}.description`)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Tweak selection, shared with the Optimizer */}
        <section
          className="rounded-2xl p-5"
          style={{ background: 'var(--card-bg)', border: '1px solid var(--border-default)' }}
        >
          <h2 className="mb-1 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>
            {t('unattended.tweaksTitle')}
          </h2>
          <p className="mb-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {t('unattended.tweaksDescription')}
          </p>

          {selectedIds.length === 0 ? (
            <div
              className="rounded-xl px-4 py-6 text-center"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}
            >
              <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                {t('unattended.noTweaksSelected')}
              </p>
              <Link
                to="/optimizer"
                className="mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium transition-colors"
                style={{ color: 'var(--text-primary)', border: '1px solid var(--border-strong)' }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t('unattended.goToOptimizer')}
              </Link>
            </div>
          ) : (
            <>
              <div
                className="mb-3 flex items-baseline gap-2 rounded-xl px-4 py-3"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <span
                  className="text-[22px] font-bold tabular-nums"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {preview?.included ?? selectedIds.length}
                </span>
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {t('unattended.includedCount', { total: selectedIds.length })}
                </span>
              </div>

              {omitted.length > 0 && (
                <div
                  className="rounded-xl px-4 py-3"
                  style={{ border: '1px solid var(--border-strong)' }}
                >
                  <p
                    className="mb-2 text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {t('unattended.omittedTitle', { count: omitted.length })}
                  </p>
                  <ul className="space-y-1.5">
                    {omitted.map((o) => (
                      <li
                        key={o.id}
                        className="text-[12px] leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span style={{ color: 'var(--text-primary)' }}>{nameFor(o.id)}</span>
                        {' — '}
                        {t(`unattended.omittedReason.${o.reason}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {savedPath && (
        <p className="mt-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {t('unattended.savedTo')}{' '}
          <span style={{ color: 'var(--text-secondary)' }}>{savedPath}</span>
          {' · '}
          {t('unattended.savedHint')}
        </p>
      )}
    </div>
  )
}
