// Dashboard tile "Control Coverage": controls of all SSPs by implementation stage. Decision IDs: ADR-0034, ADR-0055, ADR-0078, ADR-0079.
import { useState } from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { CONTROL_STATUSES } from '@/models/implementationStatus';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { useI18n } from '@/shared/i18n';
import { STATUS_LOOK } from '@/shared/statusLook';
import { Icon } from '@/shared/icon/Icon';
import { AXIS_TICK, TOOLTIP_NUMBER } from './chartStyle';
import type { ControlCoverageSummary } from './controlCoverage';

export function ControlCoverageTile({ coverage }: { coverage: ControlCoverageSummary }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const chartData = CONTROL_STATUSES.map((bucket) => ({
    bucket,
    label: t(STATUS_LOOK[bucket].labelKey),
    value: coverage.workspaceTotals[bucket],
  }));

  return (
    <section>
      <h2>{t('dashboard_control_heading')}</h2>
      <p>{t('dashboard_control_desc')}</p>

      {coverage.bySsp.length === 0 && (
        <p data-testid="dashboard-control-empty"><Icon name="empty" /> {t('ssp_empty')}</p>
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
                    <Cell key={d.bucket} fill={STATUS_LOOK[d.bucket].color} />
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
            <StackableTable
              compact="named"
              testId="dashboard-control-table"
              columns={[t('dashboard_table_col_ssp'), ...CONTROL_STATUSES.map((s) => t(STATUS_LOOK[s].labelKey)), t('dashboard_table_col_total')]}
            >
              {coverage.bySsp.map((row) => (
                <StackRow key={row.uuid} data-testid={`dashboard-control-row-${row.uuid}`}>
                  <StackCell label={t('dashboard_table_col_ssp')}>{row.title}</StackCell>
                  {CONTROL_STATUSES.map((bucket) => (
                    <StackCell key={bucket} label={t(STATUS_LOOK[bucket].labelKey)}>{row.counts[bucket]}</StackCell>
                  ))}
                  <StackCell label={t('dashboard_table_col_total')}>{row.total}</StackCell>
                </StackRow>
              ))}
            </StackableTable>
          </CollapsibleSection>
        </>
      )}
    </section>
  );
}
