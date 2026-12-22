// Dashboard tile "Control Coverage": controls of all SSPs by implementation stage. Decision IDs: ADR-0034, ADR-0055.
import { useState } from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { useI18n } from '@/shared/i18n';
import { AXIS_TICK, TOOLTIP_NUMBER } from './chartStyle';
import { COVERAGE_BUCKETS, type ControlCoverageSummary, type CoverageBucket } from './controlCoverage';

const BUCKET_LABEL_KEY: Record<CoverageBucket, string> = {
  unspecified: 'dashboard_status_unspecified',
  planned: 'implementation_status_planned',
  alternative: 'implementation_status_alternative',
  partial: 'implementation_status_partial',
  implemented: 'implementation_status_implemented',
  'not-applicable': 'implementation_status_not-applicable',
};

// Reuses existing ADR-0010 tokens rather than introducing new raw colors (ADR-0034): implemented
// = ok, partial = warning, alternative = the muted implementation-domain accent (a compensating
// measure, not the literal control), planned = neutral bronze (acknowledged, not yet protecting),
// not-applicable = neutral muted text (excluded, neither good nor bad), unspecified = error (a
// real data gap worth flagging).
const BUCKET_COLOR: Record<CoverageBucket, string> = {
  implemented: 'var(--color-ok)',
  partial: 'var(--color-warning)',
  alternative: 'var(--color-impl-muted)',
  planned: 'var(--color-accent-bronze)',
  'not-applicable': 'var(--color-text-muted)',
  unspecified: 'var(--color-error)',
};

export function ControlCoverageTile({ coverage }: { coverage: ControlCoverageSummary }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const chartData = COVERAGE_BUCKETS.map((bucket) => ({
    bucket,
    label: t(BUCKET_LABEL_KEY[bucket]),
    value: coverage.workspaceTotals[bucket],
  }));

  return (
    <section>
      <h2>{t('dashboard_control_heading')}</h2>
      <p>{t('dashboard_control_desc')}</p>

      {coverage.bySsp.length === 0 && (
        <p data-testid="dashboard-control-empty">📂 {t('ssp_empty')}</p>
      )}

      {coverage.bySsp.length > 0 && (
        <>
          <h3>{t('dashboard_control_totals_heading')}</h3>
          {coverage.notRequired > 0 && (
            <p data-testid="dashboard-control-not-required">
              <small>
                {t('dashboard_control_not_required', { count: coverage.notRequired })}
              </small>
            </p>
          )}
          <div
            role="img"
            aria-label={t('dashboard_chart_totals_aria')}
            style={{ width: '100%', height: 220 }}
            data-testid="dashboard-totals-chart"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={180}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 24, right: 24 }}>
                <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={110} tick={AXIS_TICK} />
                <Tooltip {...TOOLTIP_NUMBER} />
                <Bar dataKey="value">
                  {chartData.map((d) => (
                    <Cell key={d.bucket} fill={BUCKET_COLOR[d.bucket]} />
                  ))}
                  <LabelList dataKey="value" position="right" fill="var(--color-text)" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <CollapsibleSection
            testId="dashboard-control-by-ssp"
            isOpen={open}
            onToggle={() => setOpen((o) => !o)}
            summary={t('dashboard_control_by_ssp_heading')}
          >
            <table data-testid="dashboard-control-table">
              <thead>
                <tr>
                  <th>{t('dashboard_table_col_ssp')}</th>
                  {COVERAGE_BUCKETS.map((bucket) => (
                    <th key={bucket}>{t(BUCKET_LABEL_KEY[bucket])}</th>
                  ))}
                  <th>{t('dashboard_table_col_total')}</th>
                </tr>
              </thead>
              <tbody>
                {coverage.bySsp.map((row) => (
                  <tr key={row.uuid} data-testid={`dashboard-control-row-${row.uuid}`}>
                    <td>{row.title}</td>
                    {COVERAGE_BUCKETS.map((bucket) => (
                      <td key={bucket}>{row.counts[bucket]}</td>
                    ))}
                    <td>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CollapsibleSection>
        </>
      )}
    </section>
  );
}
