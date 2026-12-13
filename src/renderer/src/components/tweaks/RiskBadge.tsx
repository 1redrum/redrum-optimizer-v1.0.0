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

const STYLES: Record<TweakRisk, { icon: typeof Info; token: string }> = {
  low: { icon: Info, token: 'low' },
  medium: { icon: AlertTriangle, token: 'medium' },
  high: { icon: ShieldAlert, token: 'high' },
  irreversible: { icon: Ban, token: 'irreversible' }
}

export function RiskBadge({ risk, compact }: { risk: TweakRisk; compact?: boolean }) {
  const { t } = useTranslation('optimizer')
  const style = STYLES[risk]
  const Icon = style.icon
  // Read from the theme rather than held here, so the badge follows light
  // and dark instead of being legible in only one of them. The level is carried
  // by the icon, the word and the text colour alone: the tinted pill behind it
  // was one more coloured rectangle in a UI that had too many.
  const colors = { color: `var(--risk-${style.token})` }
  const label = t(`risk.${risk}`)

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium"
      style={colors}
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
