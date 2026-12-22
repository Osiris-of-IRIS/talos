// Recharts draws tooltips and axes in its own light colours: these are the tokens of the theme (ADR-0010, ADR-0034).
export const TOOLTIP_STYLE = {
  contentStyle: {
    background: 'var(--color-bg-elevated)',
    border: '1px solid var(--color-border-strong)',
    borderRadius: 'var(--radius)',
  },
  labelStyle: { color: 'var(--color-text)' },
  itemStyle: { color: 'var(--color-text)' },
  cursor: { fill: 'var(--color-border)', fillOpacity: 0.35, stroke: 'none' },
} as const;
/** For charts with one unnamed series: the number alone, not "value : 12". */
export const TOOLTIP_NUMBER = { ...TOOLTIP_STYLE, separator: '', formatter: (value: unknown) => [String(value), ''] as [string, string] };
export const AXIS_TICK = { fill: 'var(--color-text)' } as const;
