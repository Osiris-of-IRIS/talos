// Create POA&Ms from results with the workspace context (plans, SSPs, catalog facts), plus the
// outcome toast. Shared by the results page and the results list (ADR-0059 §1). Decision IDs: ADR-0059.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { createPoamsForResults, type CreatePoamsOutcome } from './createPoams';
import { usePoamFacts } from './usePoamFacts';

export function useCreatePoams() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const plans = useWorkspaceArtifacts<AssessmentPlan>('assessmentPlan');
  const ssps = useWorkspaceSsps();
  const { factsOf, ready } = usePoamFacts();
  const [creating, setCreating] = useState(false);

  async function create(
    results: readonly StoredArtifact<AssessmentResults>[],
    skipped = 0,
  ): Promise<CreatePoamsOutcome> {
    setCreating(true);
    try {
      const outcome = await createPoamsForResults(results, { plans, ssps, factsOf });
      showToast(
        t('poam_created_toast', {
          count: String(outcome.created.length),
          skipped: String(skipped),
          nothing: String(outcome.nothingOpen.length),
          blocked: String(outcome.blocked.length),
        }),
        outcome.blocked.length > 0 || outcome.created.length === 0 ? 'warning' : 'info',
      );
      return outcome;
    } finally {
      setCreating(false);
    }
  }
  return { create, creating: creating || !ready };
}
