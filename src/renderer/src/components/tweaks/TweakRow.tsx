import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  RotateCcw,
  Shield
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { RiskBadge } from './RiskBadge'
import type { Tweak, TweakState } from '@shared/tweaks/types'

/**
 * One tweak in the Optimizer list.
 *
 * Three things here that redrum-optimizer-v1.0.1 could not show, and that are
 * the whole reason for the port:
 *
 *  - **The current state.** v1.0.1 rendered an empty switch, so there was no way
 *    to tell what was already applied. The icon on the left is the machine's
 *    actual state, read back from the registry.
 *  - **What it changes.** v1.0.1's only disclosure was the generated PowerShell.
 *    Expanding a row lists the changes in words.
 *  - **The risk.** See RiskBadge.
 *
 * The state indicator and the selection checkbox are deliberately separate
 * controls. Conflating them — a switch that is both "is applied" and "apply
 * this" — is what makes a tool like this feel unpredictable: you can no longer
 * tell whether you are reading the machine or instructing it.
 */

/**
 * The machine's current state for this tweak.
 *
 * The tooltip and the accessible name go on a wrapping `span`, not on the icon:
 * lucide renders an `<svg>` and passes unknown props straight through, so a
 * `title` attribute there produces no tooltip and no accessible name — it just
 * silently does nothing.
 */
function StateIcon({ state }: { state: TweakState | undefined }) {
  const { t } = useTranslation('optimizer')

  const { Icon, tone, labelKey } =
    !state || state.applied === null
      ? { Icon: CircleHelp, tone: 'text-zinc-600', labelKey: 'state.unknown' }
      : state.applied === true
        ? { Icon: CircleCheck, tone: 'text-emerald-500', labelKey: 'state.applied' }
        : state.applied === 'partial'
          ? { Icon: CircleDashed, tone: 'text-amber-500', labelKey: 'state.partial' }
          : { Icon: CircleDashed, tone: 'text-zinc-600', labelKey: 'state.notApplied' }

  const label = t(labelKey)

  return (
    <span
      className={cn('flex shrink-0 items-center', tone)}
      // An unreadable state is more useful as the reason than as the word
      // "unknown", so the error takes the tooltip when there is one.
      title={state?.error ?? label}
      role="img"
      aria-label={label}
    >
      <Icon size={16} aria-hidden />
    </span>
  )
}

export interface TweakRowProps {
  tweak: Tweak
  state: TweakState | undefined
  selected: boolean
  onToggle: (id: string) => void
  /** Set when the app is not elevated and this tweak needs it. */
  blocked?: boolean
}

export function TweakRow({ tweak, state, selected, onToggle, blocked }: TweakRowProps) {
  const { t } = useTranslation('optimizer')
  const [expanded, setExpanded] = useState(false)

  // A tweak already in the state it wants is still selectable — re-applying is
  // harmless and sometimes the point after a Windows update has reset a policy —
  // but it is not what the user is looking for, so it reads quieter.
  const alreadyApplied = state?.applied === true

  return (
    <div
      className={cn(
        'rounded-lg border transition-colors',
        selected ? 'border-zinc-600 bg-zinc-900/60' : 'border-zinc-800/80 bg-zinc-900/20',
        blocked && 'opacity-60'
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <input
          type="checkbox"
          checked={selected}
          disabled={blocked}
          onChange={() => onToggle(tweak.id)}
          className="size-4 shrink-0 cursor-pointer accent-zinc-400"
          aria-label={t(tweak.labelKey)}
        />
        <StateIcon state={state} />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn('truncate text-sm', alreadyApplied ? 'text-zinc-400' : 'text-zinc-200')}
            >
              {t(tweak.labelKey)}
            </span>
            <RiskBadge risk={tweak.risk} />
            {tweak.requiresReboot && (
              <span
                className="inline-flex shrink-0 items-center gap-1 text-[11px] text-zinc-400"
                title={t('needsRebootHint')}
              >
                <RotateCcw size={11} aria-hidden />
                {t('needsReboot')}
              </span>
            )}
            {blocked && (
              <span
                className="inline-flex shrink-0 items-center gap-1 text-[11px] text-amber-500"
                title={t('needsAdminHint')}
              >
                <Shield size={11} aria-hidden />
                {t('needsAdmin')}
              </span>
            )}
          </div>
          {tweak.descriptionKey && (
            <p className="mt-0.5 truncate text-xs text-zinc-400">{t(tweak.descriptionKey)}</p>
          )}
          {state?.error && (
            <p className="mt-0.5 truncate text-xs text-amber-600" title={state.error}>
              {t('state.unreadable')}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="shrink-0 rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-300"
          aria-expanded={expanded}
          aria-label={t('showChanges')}
        >
          <ChevronRight
            size={14}
            className={cn('transition-transform', expanded && 'rotate-90')}
            aria-hidden
          />
        </button>
      </div>

      {expanded && (
        <div className="border-t border-zinc-800/80 px-3 py-2">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
            {t('changesHeading', { count: tweak.changes.length })}
          </p>
          <ul className="space-y-1">
            {tweak.changes.map((change, i) => (
              <li
                key={i}
                // Registry paths are long and must not be re-wrapped into
                // something that looks like a different path.
                className="break-all font-mono text-[11px] leading-relaxed text-zinc-400"
              >
                {change}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
