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
import type { StoredArtifact } from './db';
import { findReferenced } from './referenceResolution';

type Ssps = readonly StoredArtifact<SystemSecurityPlan>[];

export function sspOfResults(results: AssessmentResults, plans: readonly StoredArtifact<AssessmentPlan>[], ssps: Ssps) {
  const plan = resultsPlan(results, plans);
  return plan && resolvePlanSsp(plan.artifact, ssps);
}

export function sspOfPoam(poam: PlanOfActionAndMilestones, ssps: Ssps) {
  return poam.importSsp && findReferenced({ href: poam.importSsp.href, backMatter: poam.backMatter }, ssps);
}
