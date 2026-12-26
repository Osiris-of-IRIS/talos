// Assessment Plan read page (ADR-0047 tabs): the SSP it assesses, its controls with objectives and
// methods, its subjects. Decision IDs: ADR-0057, ADR-0047, ADR-0054, ADR-0104.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useToast } from '@/shared/toast';
import { AutomatedAudit } from '@/features/automation/AutomatedAudit';
import { createResultsForPlans } from '@/features/assessmentResults/createResults';
import { useI18n } from '@/shared/i18n';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { HeaderAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { SUBJECT_TYPES } from '@/models/assessmentSubjects';
import { Icon } from '@/shared/icon/Icon';
import { SubjectList } from './TaskSubjects';
import { useSubjectOptions } from './useSubjectOptions';
import { TasksTab } from './TasksTab';
import { TermsTab } from './TermsTab';
import { AssessmentControlsTable } from './AssessmentControlsTable';

export function ImportSspView({ plan }: { plan: AssessmentPlan }) {
  const { t } = useI18n();
  const ssps = useWorkspaceSsps();
  const ssp = resolvePlanSsp(plan, ssps);
  return (
    <p data-testid="ap-import-ssp">
      {t('ap_import_ssp_label')}{' '}
      {ssp ? (
        <Link to={`/ssps/${ssp.uuid}`}><Icon name="ssp" /> {ssp.artifact.metadata.title}</Link>
      ) : (
        <span data-testid="ap-import-ssp-unresolved">
          <Icon name="warning" /> {t('ap_import_ssp_unresolved', { href: plan.importSsp?.href ?? '' })}
        </span>
      )}
    </p>
  );
}

/** One line per entry; another tool's subject types are counted, not named. */
function PlanSubjects({ plan }: { plan: AssessmentPlan }) {
  const { t } = useI18n();
  const options = useSubjectOptions(plan);
  return (
    <ul data-testid="ap-subjects">
      {plan.assessmentSubjects!.map((s, i) => (
        <li key={i}>
          {(SUBJECT_TYPES as readonly string[]).includes(s.type) ? (
            <SubjectList subjects={[s]} options={options} />
          ) : (
            <>
              {s.type}: {s.includeAll ? t('ap_subject_all') : t('ap_subject_count', { count: String(s.includeSubjects?.length ?? 0) })}
            </>
          )}
          {s.excludeSubjects && <small> {t('ap_subject_excluded', { count: String(s.excludeSubjects.length) })}</small>}
        </li>
      ))}
    </ul>
  );
}

export function AssessmentPlanDetailPage() {
  const { t } = useI18n();
  const { uuid = '' } = useParams();
  const { record, reload } = useArtifactRecord<AssessmentPlan>('assessmentPlan', uuid);
  const index = useCatalogIndex();
  const ssps = useWorkspaceSsps();
  const rows = useMemo(() => (record ? assessmentRowsOf(record.artifact) : []), [record]);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [auditing, setAuditing] = useState(false);
  if (record === undefined) return <p>{t('common_loading')}</p>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/assessment-plans"
        listLabel={t('landing_feature_assessment_plans')}
        message={t('ap_not_found')}
        testId="ap-not-found"
      />
    );
  }
  const plan = record.artifact;
  return (
    <ArtifactPage
      type="assessmentPlan"
      record={record}
      onUpdated={reload}
      testId="ap-detail"
      listPath="/assessment-plans"
      listLabel={t('landing_feature_assessment_plans')}
      editPath={`/assessment-plans/${record.uuid}/edit`}
      editTestId="ap-edit"
      actions={
        <HeaderAction
          icon="results"
          label={t('ar_record_results')}
          disabled={creating}
          testId="ap-record-results"
          onClick={() => {
            setCreating(true);
            void createResultsForPlans([record])
              .then(({ created }) => {
                if (created[0]) navigate(`/assessment-results/${created[0].uuid}/edit?tab=results`);
                else showToast(t('ar_plan_blocked_toast'), 'warning');
              })
              .finally(() => setCreating(false));
          }}
        />
      }
      menu={[{ icon: 'automation', label: t('audit_open'), onClick: () => setAuditing(true), testId: 'audit-open' }]}
      banner={<AutomatedAudit plan={record.uuid} ssp={resolvePlanSsp(plan, ssps)?.uuid} open={auditing} onClose={() => setAuditing(false)} />}
      tabs={[
        {
          id: 'import-ssp',
          label: t('tab_import_ssp'),
          render: () => <ImportSspView key={record.updatedAt} plan={plan} />,
        },
        {
          id: 'controls',
          label: t('tab_reviewed_controls'),
          count: rows.length,
          render: () =>
            rows.length > 0 ? (
              <AssessmentControlsTable rows={rows} index={index} />
            ) : (
              <EmptyTab>{t('ap_no_controls')}</EmptyTab>
            ),
        },
        {
          id: 'tasks',
          label: t('tab_tasks'),
          count: plan.tasks?.length ?? 0,
          render: () => <TasksTab plan={plan} />,
        },
        {
          id: 'terms',
          label: t('tab_terms'),
          count: plan.termsAndConditions?.parts?.length ?? 0,
          render: () => <TermsTab plan={plan} />,
        },
        {
          id: 'subjects',
          label: t('tab_subjects'),
          count: plan.assessmentSubjects?.length ?? 0,
          render: () =>
            (plan.assessmentSubjects ?? []).length > 0 ? (
              <PlanSubjects plan={plan} />
            ) : (
              <EmptyTab>{t('ap_no_subjects')}</EmptyTab>
            ),
        },
      ]}
    />
  );
}
