// Create POA&Ms from assessment results (ADR-0059 §1). Results are a gated workflow input (G11,
// ADR-0040 §6): only compliant results get a POA&M; results without a not-satisfied finding get none.
// Decision IDs: ADR-0059, ADR-0040.
import { ArtifactRepository } from '@/data/artifactRepository';
import { gateRecord } from '@/data/complianceCheck';
import { loadUserSettings } from '@/data/userSettingsStore';
import { createPoam } from '@/data/poamGeneration';
import { type ControlFacts } from '@/data/poamOrder';
import { resultsPlan } from '@/data/assessmentResultsGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { logger } from '@/shared/logger';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';

export interface CreatePoamsOutcome {
  created: StoredArtifact<PlanOfActionAndMilestones>[];
  blocked: StoredArtifact<AssessmentResults>[];
  /** Results without a not-satisfied finding: nothing to plan. */
  nothingOpen: StoredArtifact<AssessmentResults>[];
}

/** Document content, not translated. */
export const poamTitle = (sspTitle: string | undefined, results: AssessmentResults) =>
  `POA&M — ${sspTitle ?? results.metadata.title}`;

interface PoamContext {
  plans: readonly StoredArtifact<AssessmentPlan>[];
  ssps: readonly StoredArtifact<SystemSecurityPlan>[];
  factsOf: (controlId: string) => ControlFacts | undefined;
}

/** The POA&M for one set of results, not stored yet. */
export async function draftPoam(record: StoredArtifact<AssessmentResults>, ctx: PoamContext): Promise<PlanOfActionAndMilestones | 'blocked' | 'nothing-open'> {
  if (!(await gateRecord(record, 'poam-results')).usable) return 'blocked';
  const { creator, documents } = await loadUserSettings();
  const plan = resultsPlan(record.artifact, ctx.plans);
  const ssp = plan ? resolvePlanSsp(plan.artifact, ctx.ssps) : undefined;
  const { poam, empty } = createPoam({
    results: record,
    sspUuid: ssp?.uuid,
    sspTitle: ssp?.artifact.metadata.title,
    title: poamTitle(ssp?.artifact.metadata.title, record.artifact),
    factsOf: ctx.factsOf,
    creator,
    versioning: documents.versioning,
  });
  return empty ? 'nothing-open' : poam;
}

export async function createPoamsForResults(results: readonly StoredArtifact<AssessmentResults>[], ctx: PoamContext): Promise<CreatePoamsOutcome> {
  const repo = ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
  const outcome: CreatePoamsOutcome = { created: [], blocked: [], nothingOpen: [] };
  for (const record of results) {
    const poam = await draftPoam(record, ctx);
    if (typeof poam === 'string') {
      (poam === 'blocked' ? outcome.blocked : outcome.nothingOpen).push(record);
      continue;
    }
    outcome.created.push(
      await repo.create({
        uuid: poam.uuid,
        type: 'planOfActionAndMilestones',
        origin: 'user',
        artifact: poam,
      }),
    );
  }
  logger.info('POA&Ms created', ['ADR-0059', 'ADR-0040'], {
    created: outcome.created.length,
    blocked: outcome.blocked.length,
    nothingOpen: outcome.nothingOpen.length,
  });
  return outcome;
}
