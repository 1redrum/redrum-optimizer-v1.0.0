/**
 * Shared Recharts styling.
 *
 * Recharts paints a flat grey band behind the hovered category on bar charts
 * (`cursor` defaults to `{ fill: '#ccc' }`), which reads as a stray rectangle in
 * both themes and is unreadable against the dark surface. Every chart here opts
 * out of it and relies on the tooltip alone.
 *
 * The tooltip itself also needs explicit text colours: without them Recharts
 * falls back to its own near-black, which disappears on the dark card.
 */

export const chartTooltipContentStyle = {
  background: 'var(--flyout-bg)',
  border: '1px solid var(--border-strong)',
  borderRadius: 10,
  fontSize: 12,
  color: 'var(--text-primary)',
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)'
} as const

export const chartTooltipLabelStyle = { color: 'var(--text-secondary)' } as const

export const chartTooltipItemStyle = { color: 'var(--text-primary)' } as const

/** Spread onto any `<Tooltip>`; drops the grey hover band and fixes contrast. */
export const chartTooltipProps = {
  cursor: false as const,
  contentStyle: chartTooltipContentStyle,
  labelStyle: chartTooltipLabelStyle,
  itemStyle: chartTooltipItemStyle
}

/**
 * For line and area charts, where the thin vertical guide actually helps read
 * the value and is not the grey band bar charts get.
 */
export const chartTooltipPropsWithGuide = {
  ...chartTooltipProps,
  cursor: { stroke: 'var(--border-strong)', strokeWidth: 1 }
}
