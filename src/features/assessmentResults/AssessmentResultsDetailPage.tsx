// Assessment Results read page (ADR-0047 tabs): the plan it records, the results table with the
// outcome counts. Decision IDs: ADR-0058, ADR-0047, ADR-0101.
import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCreatePoams } from '@/features/poams/useCreatePoams';
import { useI18n } from '@/shared/i18n';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { HeaderAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { sspOfPoam, sspOfResults } from '@/data/assessedSsp';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { resultRowsOf, resultSummary, resultsPlan } from '@/data/assessmentResultsGeneration';
import { Icon } from '@/shared/icon/Icon';
import { AssessorConflicts } from './AssessorConflicts';
import { ResultsTable } from './ResultsTable';
import { ResultSummaryLine } from './ResultSummaryLine';

export function ImportApView({ results }: { results: AssessmentResults }) {
  const { t } = useI18n();
  const plans = useWorkspaceArtifacts<AssessmentPlan>('assessmentPlan');
  const plan = resultsPlan(results, plans);
  const result = results.results[0];
  return (
    <div data-testid="ar-import-ap">
      <p>
        {t('ar_import_ap_label')}{' '}
        {plan ? (
          <Link to={`/assessment-plans/${plan.uuid}`}><Icon name="plan" /> {plan.artifact.metadata.title}</Link>
        ) : (
          <span data-testid="ar-import-ap-unresolved">
            <Icon name="warning" /> {t('ar_import_ap_unresolved', { href: results.importAp?.href ?? '' })}
          </span>
        )}
      </p>
      {result && (
        <p>
          {t('ar_period', {
            start: result.start.slice(0, 10),
            end: result.end?.slice(0, 10) ?? '…',
          })}
        </p>
      )}
    </div>
  );
}

export function AssessmentResultsDetailPage() {
  const { t } = useI18n();
  const { uuid = '' } = useParams();
  const { record, reload } = useArtifactRecord<AssessmentResults>('assessmentResults', uuid);
  const index = useCatalogIndex();
  const rows = useMemo(() => (record ? resultRowsOf(record.artifact) : []), [record]);
  const navigate = useNavigate();
  const { create, creating } = useCreatePoams();
  const ssps = useWorkspaceSsps();
  const plans = useWorkspaceArtifacts<AssessmentPlan>('assessmentPlan');
  const poams = useWorkspaceArtifacts<PlanOfActionAndMilestones>('planOfActionAndMilestones');
  if (record === undefined) return <p>{t('common_loading')}</p>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/assessment-results"
        listLabel={t('landing_feature_assessment_results')}
        message={t('ar_not_found')}
        testId="ar-not-found"
      />
    );
  }
  const ssp = sspOfResults(record.artifact, plans, ssps);
  // A system keeps one POA&M: later results change it (ADR-0101 §1).
  const hasPoam = ssp && poams.some((p) => sspOfPoam(p.artifact, ssps)?.uuid === ssp.uuid);
  return (
    <ArtifactPage
      type="assessmentResults"
      record={record}
      onUpdated={reload}
      testId="ar-detail"
      listPath="/assessment-results"
      listLabel={t('landing_feature_assessment_results')}
      editPath={`/assessment-results/${record.uuid}/edit`}
      editTestId="ar-edit"
      actions={
        hasPoam ? (
          <HeaderAction icon="poam" label={t('actions_heading')} to={`/ssps/${ssp.uuid}/actions`} testId="ar-update-actions" />
        ) : (
          <HeaderAction
            icon="poam"
            label={t('poam_create')}
            disabled={creating}
            testId="ar-create-poam"
            onClick={() =>
              void create([record]).then(({ created }) => {
                if (created[0]) navigate(`/poams/${created[0].uuid}/edit?tab=items`);
              })
            }
          />
        )
      }
      banner={
        <>
          <ResultSummaryLine summary={resultSummary(record.artifact)} />
          <AssessorConflicts results={record.artifact} index={index} />
        </>
      }
      tabs={[
        {
          id: 'plan',
          label: t('tab_assessment_plan'),
          render: () => <ImportApView key={record.updatedAt} results={record.artifact} />,
        },
        {
          id: 'results',
          label: t('tab_results'),
          count: rows.length,
          render: () =>
            rows.length > 0 ? (
              <ResultsTable rows={rows} index={index} />
            ) : (
              <EmptyTab>{t('ap_no_controls')}</EmptyTab>
            ),
        },
      ]}
    />
  );
}
