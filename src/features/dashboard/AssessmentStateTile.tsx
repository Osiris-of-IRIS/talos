// Dashboard tile "Assessment State" (ADR-0060, ticket #11d): per SSP how many still-required controls
// have a current satisfied / not-satisfied finding, an outdated one or none, the newest assessment
// date and the open/overdue POA&M items. "Current" = the setting `assessment.currentForMonths`.
// Decision IDs: ADR-0060, ADR-0034.
import { useEffect, useMemo, useState } from 'react';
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
import { useI18n } from '@/shared/i18n';
import { useUserSettings } from '@/shared/useUserSettings';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { useAssessmentPlansStore } from '@/features/assessmentPlans/store';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { usePoamsStore } from '@/features/poams/store';
import type { StoredArtifact } from '@/data/db';
import type { SystemSecurityPlan } from '@/models/ssp';
import {
  ASSESSMENT_BUCKETS,
  computeAssessmentState,
  type AssessmentBucket,
} from './assessmentState';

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
  ssps: StoredArtifact<SystemSecurityPlan>[];
  isRequired: (ssp: StoredArtifact<SystemSecurityPlan>, controlId: string) => boolean;
}

export function AssessmentStateTile({ ssps, isRequired }: Props) {
  const { t } = useI18n();
  const settings = useUserSettings();
  const months = settings.assessment.currentForMonths;
  const { items: plans, load: loadPlans } = useAssessmentPlansStore();
  const { items: results, load: loadResults } = useAssessmentResultsStore();
  const { items: poams, load: loadPoams } = usePoamsStore();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void loadPlans();
    void loadResults();
    void loadPoams();
  }, [loadPlans, loadResults, loadPoams]);

  const today = new Date().toISOString().slice(0, 10);
  const state = useMemo(
    () => computeAssessmentState({ ssps, isRequired, results, plans, poams, months, today }),
    [ssps, isRequired, results, plans, poams, months, today],
  );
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
      {ssps.length === 0 ? (
        <p data-testid="dashboard-assessment-empty">📂 {t('ssp_empty')}</p>
      ) : (
        <>
          {results.length === 0 && (
            <p data-testid="dashboard-assessment-no-results">
              {t('dashboard_assessment_no_results')}{' '}
              <Link to="/assessment-plans">📋 {t('landing_feature_assessment_plans')}</Link>
            </p>
          )}
          <div
            role="img"
            aria-label={t('dashboard_assessment_chart_aria')}
            style={{ width: '100%', height: 260 }}
            data-testid="dashboard-assessment-chart"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={300} minHeight={220}>
              <BarChart data={chartData} margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
                <XAxis dataKey="label" tick={{ fill: 'var(--color-text)' }} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--color-text)' }} />
                <Tooltip />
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
            <table data-testid="dashboard-assessment-table">
              <thead>
                <tr>
                  <th>{t('dashboard_table_col_ssp')}</th>
                  {ASSESSMENT_BUCKETS.map((b) => (
                    <th key={b}>{t(LABEL_KEY[b])}</th>
                  ))}
                  <th>{t('dashboard_assessment_col_current')}</th>
                  <th>{t('dashboard_assessment_col_last')}</th>
                  <th>{t('dashboard_assessment_col_poam')}</th>
                </tr>
              </thead>
              <tbody>
                {state.bySsp.map((row) => (
                  <tr key={row.uuid} data-testid={`dashboard-assessment-row-${row.uuid}`}>
                    <td>
                      <Link to={`/ssps/${row.uuid}`}>{row.title}</Link>
                    </td>
                    {ASSESSMENT_BUCKETS.map((b) => (
                      <td key={b}>{row.counts[b]}</td>
                    ))}
                    <td>{row.currentPercent} %</td>
                    <td>{row.lastAssessed || '—'}</td>
                    <td>
                      {t('poam_summary_open', { count: String(row.poam.open) })}
                      {row.poam.overdue > 0 && (
                        <strong>
                          {' '}
                          · ⏰ {t('poam_summary_overdue', { count: String(row.poam.overdue) })}
                        </strong>
                      )}
                    </td>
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
