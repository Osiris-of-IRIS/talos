// Create assessment results from plans (ADR-0058 §1). A plan is a gated workflow input (G10,
// ADR-0040 §6): only compliant plans get results. Decision IDs: ADR-0058, ADR-0040.
import { ArtifactRepository } from '@/data/artifactRepository';
import { gateRecord } from '@/data/complianceCheck';
import { loadUserSettings } from '@/data/userSettingsStore';
import { createAssessmentResults, resultsPlan } from '@/data/assessmentResultsGeneration';
import { logger } from '@/shared/logger';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';

export interface CreateResultsOutcome {
  created: StoredArtifact<AssessmentResults>[];
  blocked: StoredArtifact<AssessmentPlan>[];
}

/** Results are titled like their plan, prefixed (document content, not translated). */
export const resultsTitle = (plan: AssessmentPlan) => `Results — ${plan.metadata.title}`;

export async function createResultsForPlans(
  plans: readonly StoredArtifact<AssessmentPlan>[],
): Promise<CreateResultsOutcome> {
  const { creator, documents } = await loadUserSettings();
  const repo = ArtifactRepository.forType<AssessmentResults>('assessmentResults');
  const outcome: CreateResultsOutcome = { created: [], blocked: [] };
  for (const plan of plans) {
    if (!(await gateRecord(plan, 'assessment-results-plan')).usable) {
      outcome.blocked.push(plan);
      continue;
    }
    const ar = createAssessmentResults({ plan, title: resultsTitle(plan.artifact), creator, versioning: documents.versioning });
    outcome.created.push(
      await repo.create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar }),
    );
  }
  logger.info('Assessment results created', ['ADR-0058', 'ADR-0040'], {
    created: outcome.created.length,
    blocked: outcome.blocked.length,
  });
  return outcome;
}

/** Plans of `plans` that no stored results document imports yet. */
export function plansWithoutResults(
  plans: readonly StoredArtifact<AssessmentPlan>[],
  results: readonly StoredArtifact<AssessmentResults>[],
): StoredArtifact<AssessmentPlan>[] {
  const done = new Set(results.map((r) => resultsPlan(r.artifact, plans)?.uuid));
  return plans.filter((p) => !done.has(p.uuid));
}
