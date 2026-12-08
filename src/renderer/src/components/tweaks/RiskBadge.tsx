import { useTranslation } from 'react-i18next'
import { AlertTriangle, Ban, Info, ShieldAlert } from 'lucide-react'
import type { TweakRisk } from '@shared/tweaks/types'

/**
 * The risk level of a tweak, as a badge.
 *
 * redrum-optimizer-v1.0.1 had no notion of risk: hiding the Widgets button and
 * uninstalling the Microsoft Store were the same kind of switch, and its
 * "Extreme" preset applied both without comment. This badge exists so the
 * difference is visible before the click, not after.
 *
 * Colour alone never carries the meaning — each level has its own icon and its
 * own word, so the distinction survives a colour-blind reader and a screenshot.
 */

const STYLES: Record<TweakRisk, { icon: typeof Info; bg: string; text: string; border: string }> = {
  low: {
    icon: Info,
    bg: 'rgba(100,116,139,0.12)',
    text: '#94a3b8',
    border: 'rgba(100,116,139,0.25)'
  },
  medium: {
    icon: AlertTriangle,
    bg: 'rgba(234,179,8,0.12)',
    text: '#eab308',
    border: 'rgba(234,179,8,0.3)'
  },
  high: {
    icon: ShieldAlert,
    bg: 'rgba(249,115,22,0.12)',
    text: '#f97316',
    border: 'rgba(249,115,22,0.3)'
  },
  irreversible: {
    icon: Ban,
    bg: 'rgba(239,68,68,0.12)',
    text: '#ef4444',
    border: 'rgba(239,68,68,0.35)'
  }
}

export function RiskBadge({ risk, compact }: { risk: TweakRisk; compact?: boolean }) {
  const { t } = useTranslation('optimizer')
  const style = STYLES[risk]
  const Icon = style.icon
  const label = t(`risk.${risk}`)

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
      style={{ background: style.bg, color: style.text, borderColor: style.border }}
      // The title carries the consequence, not a repeat of the label — a tooltip
      // that says "High: high" is worse than no tooltip.
      title={t(`risk.${risk}.description`)}
    >
      <Icon size={11} aria-hidden />
      {!compact && label}
      {compact && <span className="sr-only">{label}</span>}
    </span>
  )
}
