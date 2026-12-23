// Assessment Results list: outcome counts, and POA&Ms for a whole run. Results are created from a plan (its page, or a
// whole run on the plans list). Decision IDs: ADR-0077, ADR-0058, ADR-0057, ADR-0059, ADR-0079.
import { Link, useNavigate } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { resultSummary } from '@/data/assessmentResultsGeneration';
import { sspOfResults } from '@/data/assessedSsp';
import type { StoredArtifact } from '@/data/db';
import { poamResults } from '@/data/poamGeneration';
import { useCreatePoams } from '@/features/poams/useCreatePoams';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useSspFilter } from '@/features/shared/assessment/useSspFilter';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { useI18n } from '@/shared/i18n';
import { ProgressBar } from '@/shared/ProgressBar';
import { percentOf } from '@/shared/ring/geometry';
import { Icon } from '@/shared/icon/Icon';
import { ResultSummaryLine } from './ResultSummaryLine';
import { useAssessmentResultsStore } from './store';

type Workspace = { ssps: StoredArtifact<SystemSecurityPlan>[]; plans: StoredArtifact<AssessmentPlan>[] };
const sspOf = (results: AssessmentResults, { ssps, plans }: Workspace) => sspOfResults(results, plans, ssps);

export function AssessmentResultsListPage() {
  const { t } = useI18n();
  const filter = useSspFilter(sspOf);
  const navigate = useNavigate();
  const { create, creating } = useCreatePoams();
  // "Create POA&Ms for this run" (ADR-0059 §1): one per results document of the run that has none yet.
  async function createRunPoams(run: StoredArtifact<AssessmentResults>[]) {
    const existing = await ArtifactRepository.forType<PlanOfActionAndMilestones>(
      'planOfActionAndMilestones',
    ).getAll();
    const done = new Set(existing.map((p) => poamResults(p.artifact, run)?.uuid));
    const todo = run.filter((r) => !done.has(r.uuid));
    const { created } = await create(todo, run.length - todo.length);
    if (created.length > 0) navigate('/poams');
  }

  return (
    <ArtifactListPage
      useStore={useAssessmentResultsStore}
      type="assessmentResults"
      name="ar"
      path="assessment-results"
      heading={t('landing_feature_assessment_results')}
      empty={t('ar_empty')}
      hint={
        <>
          <small>{t('ar_list_hint')}</small> <Link to="/assessment-plans"><Icon name="plan" /> {t('landing_feature_assessment_plans')}</Link>
        </>
      }
      filter={filter}
      runActions={(_keyword, run) => (
        <button
          type="button"
          disabled={creating}
          onClick={() => void createRunPoams(run)}
          data-testid="ar-run-create-poams"
        >
          <Icon name="poam" /> {t('poam_run_create')}
        </button>
      )}
      row={({ artifact }) => {
        const summary = resultSummary(artifact);
        const assessed = summary.satisfied + summary.notSatisfied;
        const percent = percentOf(assessed, summary.total);
        return {
          showRuns: true,
          facts: <ResultSummaryLine summary={summary} />,
          progress: percent !== null && <ProgressBar done={assessed} total={summary.total} text={t('list_share_assessed', { percent })} />,
        };
      }}
    />
  );
}
