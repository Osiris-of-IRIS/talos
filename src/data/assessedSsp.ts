/**
 * The SSP an assessment document is about: results through their plan, a POA&M directly. The one place for the dashboard,
 * the pages and the filter of the lists. Pure. Decision IDs: ADR-0079, ADR-0058, ADR-0059, ADR-0060.
 */
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { resultsPlan } from './assessmentResultsGeneration';
import { resolvePlanSsp } from './assessmentTags';
import { normalizeControlIdKey } from './catalogResolution';
import type { StoredArtifact } from './db';
import { inOrderMade, latestFindings } from './latestFindings';
import { findReferenced } from './referenceResolution';

type Ssps = readonly StoredArtifact<SystemSecurityPlan>[];

/** The results documents of each SSP, by its uuid, in the order they were made. */
export function resultsBySsp(
  results: readonly StoredArtifact<AssessmentResults>[],
  plans: readonly StoredArtifact<AssessmentPlan>[],
  ssps: Ssps,
): Map<string, StoredArtifact<AssessmentResults>[]> {
  const documents = new Map<string, StoredArtifact<AssessmentResults>[]>();
  for (const record of inOrderMade(results)) {
    const ssp = sspOfResults(record.artifact, plans, ssps);
    if (ssp) documents.set(ssp.uuid, [...(documents.get(ssp.uuid) ?? []), record]);
  }
  return documents;
}

/** The POA&Ms of each SSP, by its uuid, in the order they were made: new actions go into the last one (ADR-0101 §1). */
export function poamsBySsp(poams: readonly StoredArtifact<PlanOfActionAndMilestones>[], ssps: Ssps): Map<string, StoredArtifact<PlanOfActionAndMilestones>[]> {
  const documents = new Map<string, StoredArtifact<PlanOfActionAndMilestones>[]>();
  for (const record of inOrderMade(poams)) {
    const ssp = sspOfPoam(record.artifact, ssps);
    if (ssp) documents.set(ssp.uuid, [...(documents.get(ssp.uuid) ?? []), record]);
  }
  return documents;
}

/** Did the latest audit of this control find it not satisfied? However long ago: until the next audit it stands. */
export type FailedControls = (sspUuid: string, controlId: string) => boolean;

export function failedControls(...args: Parameters<typeof resultsBySsp>): FailedControls {
  const latest = new Map([...resultsBySsp(...args)].map(([uuid, docs]) => [uuid, latestFindings(docs.map((d) => d.artifact))]));
  return (sspUuid, controlId) => latest.get(sspUuid)?.get(normalizeControlIdKey(controlId))?.finding.target.status.state === 'not-satisfied';
}

export function sspOfResults(results: AssessmentResults, plans: readonly StoredArtifact<AssessmentPlan>[], ssps: Ssps) {
  const plan = resultsPlan(results, plans);
  return plan && resolvePlanSsp(plan.artifact, ssps);
}

export function sspOfPoam(poam: PlanOfActionAndMilestones, ssps: Ssps) {
  return poam.importSsp && findReferenced({ href: poam.importSsp.href, backMatter: poam.backMatter }, ssps);
}
