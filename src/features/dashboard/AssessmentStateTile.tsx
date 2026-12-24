// Dashboard tile "Assessment State" (ADR-0060, ticket #11d): per SSP how many still-required controls
// have a current satisfied / not-satisfied finding, an outdated one or none, the newest assessment
// date and the open/overdue POA&M items. "Current" = the setting `assessment.currentForMonths`.
// Decision IDs: ADR-0060, ADR-0034, ADR-0079.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { useI18n } from '@/shared/i18n';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { Icon } from '@/shared/icon/Icon';
import {
  ASSESSMENT_BUCKETS,
  type AssessmentBucket,
  type AssessmentState,
} from './assessmentState';
import { AXIS_TICK, TOOLTIP_NUMBER } from './chartStyle';

const LABEL_KEY: Record<AssessmentBucket, string> = {
  satisfied: 'dashboard_assessment_satisfied',
  'not-satisfied': 'dashboard_assessment_not_satisfied',
  outdated: 'dashboard_assessment_outdated',
  never: 'dashboard_assessment_never',
};
// Existing ADR-0010 tokens (ADR-0034): a current failure is the alarm, never assessed a data gap.
const COLOR: Record<AssessmentBucket, string> = {
  satisfied: 'var(--color-ok)',
  'not-satisfied': 'var(--color-error)',
  outdated: 'var(--color-warning)',
  never: 'var(--color-text-muted)',
};

interface Props {
  state: AssessmentState;
  /** How long a finding is current, from the settings. */
  months: number;
  hasResults: boolean;
}

export function AssessmentStateTile({ state, months, hasResults }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const chartData = ASSESSMENT_BUCKETS.map((bucket) => ({
    bucket,
    label: t(LABEL_KEY[bucket]),
    value: state.totals[bucket],
  }));

  return (
    <section data-testid="dashboard-assessment">
      <h2>{t('dashboard_assessment_heading')}</h2>
      <p>{t('dashboard_assessment_desc')}</p>
      <p data-testid="dashboard-assessment-window">
        <small>
          {t('dashboard_assessment_window', { months: String(months), cutoff: state.cutoff })}{' '}
          <Link to="/settings">{t('dashboard_assessment_change')}</Link>
        </small>
      </p>
      {state.bySsp.length === 0 ? (
        <p data-testid="dashboard-assessment-empty"><Icon name="empty" /> {t('ssp_empty')}</p>
      ) : (
        <>
          {!hasResults && (
            <p data-testid="dashboard-assessment-no-results">
              {t('dashboard_assessment_no_results')}{' '}
              <Link to="/assessment-plans"><Icon name="plan" /> {t('landing_feature_assessment_plans')}</Link>
            </p>
          )}
          <div
            role="img"
            aria-label={t('dashboard_assessment_chart_aria')}
            style={{ width: '100%', height: 260 }}
            data-testid="dashboard-assessment-chart"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={220}>
              <BarChart data={chartData} margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} />
                <Tooltip {...TOOLTIP_NUMBER} />
                <Bar dataKey="value" isAnimationActive={false}>
                  {chartData.map((d) => (
                    <Cell key={d.bucket} fill={COLOR[d.bucket]} />
                  ))}
                  <LabelList dataKey="value" position="top" fill="var(--color-text)" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <CollapsibleSection
            testId="dashboard-assessment-by-ssp"
            isOpen={open}
            onToggle={() => setOpen((o) => !o)}
            summary={t('dashboard_assessment_by_ssp_heading')}
          >
            <StackableTable
              compact="named"
              testId="dashboard-assessment-table"
              columns={[
                t('dashboard_table_col_ssp'),
                ...ASSESSMENT_BUCKETS.map((b) => t(LABEL_KEY[b])),
                t('dashboard_assessment_col_current'),
                t('dashboard_assessment_col_last'),
                t('dashboard_assessment_col_poam'),
              ]}
            >
              {state.bySsp.map((row) => (
                <StackRow key={row.uuid} data-testid={`dashboard-assessment-row-${row.uuid}`}>
                  <StackCell label={t('dashboard_table_col_ssp')}>
                    <Link to={`/ssps/${row.uuid}`}>{row.title}</Link>
                  </StackCell>
                  {ASSESSMENT_BUCKETS.map((b) => (
                    <StackCell key={b} label={t(LABEL_KEY[b])}>{row.counts[b]}</StackCell>
                  ))}
                  <StackCell label={t('dashboard_assessment_col_current')}>{row.currentPercent} %</StackCell>
                  <StackCell label={t('dashboard_assessment_col_last')}>{row.lastAssessed || '—'}</StackCell>
                  <StackCell label={t('dashboard_assessment_col_poam')}>
                    {t('poam_summary_open', { count: String(row.poam.open) })}
                    {row.poam.overdue > 0 && (
                      <strong>
                        {' '}
                        · <Icon name="overdue" /> {t('poam_summary_overdue', { count: String(row.poam.overdue) })}
                      </strong>
                    )}
                  </StackCell>
                </StackRow>
              ))}
            </StackableTable>
          </CollapsibleSection>
        </>
      )}
    </section>
  );
}
