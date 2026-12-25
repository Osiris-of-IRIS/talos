// The first POA&M of a system, made from assessment results (ADR-0059 §1, ADR-0101 §1). Results are a gated workflow input (G11,
// ADR-0040 §6): only compliant results get a POA&M; results without a not-satisfied finding get none, and a system that has one keeps
// it: later results change that one (`actions.ts`). Decision IDs: ADR-0059, ADR-0101, ADR-0040.
import { ArtifactRepository } from '@/data/artifactRepository';
import { poamsBySsp, sspOfResults } from '@/data/assessedSsp';
import { gateRecord } from '@/data/complianceCheck';
import { loadUserSettings } from '@/data/userSettingsStore';
import { createPoam, poamResults } from '@/data/poamGeneration';
import type { ControlFacts } from '@/data/poamOrder';
import { logger } from '@/shared/logger';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { poamTitle } from './actions';

type Results = StoredArtifact<AssessmentResults>;
export interface CreatePoamsOutcome {
  created: StoredArtifact<PlanOfActionAndMilestones>[];
  blocked: Results[];
  /** Results without a not-satisfied finding: nothing to plan. */
  nothingOpen: Results[];
  /** There is a POA&M for the system, or for these results. */
  existing: Results[];
}

interface PoamContext {
  plans: readonly StoredArtifact<AssessmentPlan>[];
  ssps: readonly StoredArtifact<SystemSecurityPlan>[];
  factsOf: (controlId: string) => ControlFacts | undefined;
}

/** The POA&M for one set of results, not stored yet. */
export async function draftPoam(record: Results, ctx: PoamContext): Promise<PlanOfActionAndMilestones | 'blocked' | 'nothing-open'> {
  if (!(await gateRecord(record, 'poam-results')).usable) return 'blocked';
  const { creator, documents } = await loadUserSettings();
  const ssp = sspOfResults(record.artifact, ctx.plans, ctx.ssps);
  const { poam, empty } = createPoam({
    results: record,
    sspUuid: ssp?.uuid,
    sspTitle: ssp?.artifact.metadata.title,
    title: poamTitle(ssp?.artifact.metadata.title ?? record.artifact.metadata.title),
    factsOf: ctx.factsOf,
    creator,
    versioning: documents.versioning,
  });
  return empty ? 'nothing-open' : poam;
}

export async function createPoamsForResults(results: readonly Results[], ctx: PoamContext): Promise<CreatePoamsOutcome> {
  const repo = ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
  const outcome: CreatePoamsOutcome = { created: [], blocked: [], nothingOpen: [], existing: [] };
  const stored = await repo.getAll();
  for (const record of results) {
    const ssp = sspOfResults(record.artifact, ctx.plans, ctx.ssps);
    const all = [...stored, ...outcome.created];
    if (ssp ? poamsBySsp(all, ctx.ssps).has(ssp.uuid) : all.some((p) => poamResults(p.artifact, [record]).length > 0)) {
      outcome.existing.push(record);
      continue;
    }
    const poam = await draftPoam(record, ctx);
    if (typeof poam === 'string') {
      (poam === 'blocked' ? outcome.blocked : outcome.nothingOpen).push(record);
      continue;
    }
    outcome.created.push(await repo.create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: poam }));
  }
  logger.info('POA&Ms created', ['ADR-0059', 'ADR-0040', 'ADR-0101'], {
    created: outcome.created.length,
    blocked: outcome.blocked.length,
    nothingOpen: outcome.nothingOpen.length,
    existing: outcome.existing.length,
  });
  return outcome;
}
