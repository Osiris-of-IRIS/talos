// Tab "Assessments": what the last audits found and how much of it is current, those with failures first (ADR-0115 §4). "Current" = the setting
// `assessment.currentForMonths`. Decision IDs: ADR-0115, ADR-0060, ADR-0079.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { ASSESSMENT_BUCKETS, type AssessmentBucket, type AssessmentState } from './assessmentState';
import { BarRows, Card, TableButton, TotalBar, type Part, type PartLook } from './parts';

const LABEL_KEY: Record<AssessmentBucket, string> = {
  satisfied: 'dashboard_assessment_satisfied',
  'not-satisfied': 'dashboard_assessment_not_satisfied',
  outdated: 'dashboard_assessment_outdated',
  never: 'dashboard_assessment_never',
};
/** A current failure is the alarm, never assessed a data gap. */
const LOOK: Record<AssessmentBucket, PartLook> = { satisfied: 'done', 'not-satisfied': 'failed', outdated: 'old', never: 'rest' };

interface Props {
  state: AssessmentState;
  /** How long a finding is current, from the settings. */
  months: number;
  hasResults: boolean;
}

export function AssessmentsTab({ state, months, hasResults }: Props) {
  const { t } = useI18n();
  const [table, setTable] = useState(false);
  if (state.bySsp.length === 0) return <p data-testid="dashboard-assessment-empty"><Icon name="empty" /> {t('ssp_empty')}</p>;
  const partsOf = (counts: Record<AssessmentBucket, number>): Part[] => ASSESSMENT_BUCKETS.map((b) => ({ look: LOOK[b], label: t(LABEL_KEY[b]), value: counts[b] }));
  const poamText = ({ open, overdue }: { open: number; overdue: number }) => [t('poam_summary_open', { count: String(open) }), ...(overdue > 0 ? [t('poam_summary_overdue', { count: String(overdue) })] : [])].join(' · ');
  return (
    <div className="dash-stack" data-testid="dashboard-assessment">
      <Card
        title={t('dashboard_assessment_heading')}
        testId="dashboard-assessment-totals"
        info={
          <>
            <p>{t('dashboard_assessment_desc')}</p>
            <p data-testid="dashboard-assessment-window">
              {t('dashboard_assessment_window', { months: String(months), cutoff: state.cutoff })} <Link to="/settings">{t('dashboard_assessment_change')}</Link>
            </p>
          </>
        }
      >
        <TotalBar parts={partsOf(state.totals)} label={t('dashboard_assessment_chart_aria')} testId="dashboard-assessment-chart" />
        {!hasResults && (
          <p data-testid="dashboard-assessment-no-results" className="dash-note">
            {t('dashboard_assessment_no_results')}{' '}
            <Link to="/assessment-plans"><Icon name="plan" /> {t('landing_feature_assessment_plans')}</Link>
          </p>
        )}
      </Card>
      <Card title={t('dashboard_by_system')} testId="dashboard-assessment-systems" actions={<TableButton name="dashboard-assessment-by-ssp" open={table} onToggle={() => setTable(!table)} />}>
        {table ? (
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
        ) : (
          <BarRows
            testId="dashboard-assessment-bars"
            rows={[...state.bySsp]
              .sort((a, b) => b.counts['not-satisfied'] - a.counts['not-satisfied'] || a.currentPercent - b.currentPercent || a.title.localeCompare(b.title))
              .map((row) => ({
                key: row.uuid,
                name: row.title,
                to: `/ssps/${row.uuid}`,
                parts: partsOf(row.counts),
                value: `${row.currentPercent} %`,
                more: [row.lastAssessed && `${t('dashboard_assessment_col_last')}: ${row.lastAssessed}`, `${t('dashboard_assessment_col_poam')}: ${poamText(row.poam)}`].filter(Boolean).join(', '),
              }))}
          />
        )}
      </Card>
    </div>
  );
}
