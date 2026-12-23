// Assessment Plans list: assistant, and results for a whole run. Decision IDs: ADR-0077, ADR-0057, ADR-0058.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { withKeyword } from '@/data/assessmentTags';
import { createResultsForPlans, plansWithoutResults } from '@/features/assessmentResults/createResults';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import type { AssessmentResults } from '@/models/assessmentResults';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { Icon } from '@/shared/icon/Icon';
import { useAssessmentPlansStore } from './store';

export function AssessmentPlansListPage() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const items = useAssessmentPlansStore((s) => s.items);
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  // "Record results for this run" (ADR-0058 §1): one results document per plan of the run that has none yet.
  async function recordRunResults(keyword: string) {
    setCreating(true);
    try {
      const existing =
        await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
      const todo = plansWithoutResults(withKeyword(items, keyword), existing);
      const { created, blocked } = await createResultsForPlans(todo);
      showToast(
        t('ar_run_created_toast', {
          count: String(created.length),
          skipped: String(withKeyword(items, keyword).length - todo.length),
          blocked: String(blocked.length),
        }),
        blocked.length > 0 ? 'warning' : 'info',
      );
      if (created.length > 0) navigate('/assessment-results');
    } finally {
      setCreating(false);
    }
  }

  return (
    <ArtifactListPage
      useStore={useAssessmentPlansStore}
      type="assessmentPlan"
      name="ap"
      path="assessment-plans"
      heading={t('landing_feature_assessment_plans')}
      empty={t('ap_empty')}
      actions={
        <Link to="/assessment-plans/assistant" data-testid="ap-assistant-link">
          <Icon name="planAssistant" /> {t('ap_assistant_link')}
        </Link>
      }
      runActions={(keyword) => (
        <button
          type="button"
          disabled={creating}
          onClick={() => void recordRunResults(keyword)}
          data-testid="ap-run-record-results"
        >
          <Icon name="results" /> {t('ar_run_record')}
        </button>
      )}
      row={() => ({ showRuns: true })}
    />
  );
}
