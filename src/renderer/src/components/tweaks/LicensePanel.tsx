import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, CircleHelp, ExternalLink, KeyRound, ShieldAlert, Wrench } from 'lucide-react'
import { api } from '@/lib/api'
import type { LicenseReport, LicenseState, LicensedProduct } from '@shared/license'

/**
 * Activation status for Windows and Office.
 *
 * This is what stands in for the one entry from redrum-optimizer-v1.0.1 that is
 * not ported — its "Ejecutar MAS" toggle, which appended
 * `irm "https://get.activated.win" | iex` to the generated script.
 *
 * Read-only, and there is no IPC handler that could make it otherwise. What it
 * offers is the thing someone with an activation problem actually needs: which
 * state the machine is in, how long they have, and the two official places to
 * fix it.
 */

const STATE_STYLE: Record<LicenseState, { icon: typeof BadgeCheck; text: string; bg: string }> = {
  licensed: { icon: BadgeCheck, text: '#10b981', bg: 'rgba(16,185,129,0.1)' },
  grace: { icon: ShieldAlert, text: '#eab308', bg: 'rgba(234,179,8,0.1)' },
  notification: { icon: ShieldAlert, text: '#f97316', bg: 'rgba(249,115,22,0.1)' },
  unlicensed: { icon: ShieldAlert, text: '#ef4444', bg: 'rgba(239,68,68,0.1)' },
  unknown: { icon: CircleHelp, text: '#94a3b8', bg: 'rgba(100,116,139,0.1)' }
}

function ProductRow({ product }: { product: LicensedProduct }) {
  const { t } = useTranslation('optimizer')
  const style = STATE_STYLE[product.state]
  const Icon = style.icon

  return (
    <div className="flex items-start gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/30 px-3 py-2.5">
      <span
        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
        style={{ background: style.bg, color: style.text }}
      >
        <Icon size={15} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-zinc-200" title={product.name}>
          {product.name}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span style={{ color: style.text }}>{t(`license.state.${product.state}`)}</span>
          {product.channel !== 'unknown' && (
            <span className="text-zinc-400">{t(`license.channel.${product.channel}`)}</span>
          )}
          {product.partialKey && (
            <span className="font-mono text-zinc-400" title={t('license.partialKeyHint')}>
              •••••-{product.partialKey}
            </span>
          )}
        </div>
        {/*
          The countdown is the only part of this panel that is time-critical, so
          it gets its own line rather than being lost among the metadata.
        */}
        {product.graceDaysRemaining !== null && (
          <p className="mt-1 text-xs" style={{ color: style.text }}>
            {t('license.graceDays', { count: product.graceDaysRemaining })}
          </p>
        )}
        {product.statusReason && (
          <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
            {t('license.reasonCode', { code: product.statusReason })}
          </p>
        )}
      </div>
    </div>
  )
}

export function LicensePanel() {
  const { t } = useTranslation('optimizer')
  const [report, setReport] = useState<LicenseReport | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setReport(await api.licenseStatus())
    } catch (error) {
      // The handler already turns a failed query into a report with an error, so
      // reaching here means IPC itself failed. Still shown rather than thrown:
      // activation status is informational and must not take the page down.
      setReport({
        windows: null,
        office: [],
        checkedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
      <header className="mb-3 flex items-center gap-2">
        <KeyRound size={15} className="text-zinc-500" aria-hidden />
        <h2 className="text-sm font-medium text-zinc-300">{t('license.title')}</h2>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="ml-auto text-xs text-zinc-500 transition-colors hover:text-zinc-300 disabled:opacity-50"
        >
          {loading ? t('license.checking') : t('license.recheck')}
        </button>
      </header>

      {report?.error && (
        <p className="mb-3 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-xs text-zinc-400">
          {t('license.unavailable')}
        </p>
      )}

      {!report?.error && (
        <div className="space-y-2">
          {report?.windows ? (
            <ProductRow product={report.windows} />
          ) : (
            !loading && <p className="text-xs text-zinc-400">{t('license.windowsNotFound')}</p>
          )}
          {report?.office.map((product) => (
            <ProductRow key={product.name} product={product} />
          ))}
        </div>
      )}

      {/*
        The two official routes. Deliberately the only actions in this panel —
        it reports state and points at Microsoft, and does nothing else.
      */}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void api.licenseOpenActivation()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          <ExternalLink size={12} aria-hidden />
          {t('license.openSettings')}
        </button>
        <button
          type="button"
          onClick={() => void api.licenseOpenActivation(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          <Wrench size={12} aria-hidden />
          {t('license.troubleshoot')}
        </button>
      </div>
    </section>
  )
}
