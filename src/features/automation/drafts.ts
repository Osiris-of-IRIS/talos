// The document a proposal would create, not stored yet (ADR-0092 §17): the preview shows it, and accepting stores it, so both are the
// same. null: it cannot be created (any more). Decision IDs: ADR-0092, ADR-0040, ADR-0057, ADR-0059, ADR-0101.
import { ArtifactRepository } from '@/data/artifactRepository';
import { generateAssessmentPlan } from '@/data/assessmentPlanGeneration';
import { gateRecord } from '@/data/complianceCheck';
import { loadUserSettings } from '@/data/userSettingsStore';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { sspOfResults } from '@/data/assessedSsp';
import { withActionChange } from '@/data/poamUpkeep';
import { describeChanges, loadActions } from '@/features/poams/actions';
import { draftPoam } from '@/features/poams/createPoams';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { Catalog } from '@/models/catalog';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { controlFactsOf } from './facts';
import type { DocumentProposal } from './store';

export async function planOf(p: DocumentProposal): Promise<AssessmentPlan | null> {
  const ssp = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(p.document.uuid);
  if (!ssp || !(await gateRecord(ssp, 'assessment-plan-ssp')).usable) return null;
  const [index, catalogs, profiles, { creator, documents }] = await Promise.all([
    loadWorkspaceIndex(),
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
    loadUserSettings(),
  ]);
  const { plan, empty } = generateAssessmentPlan({ ssp, index, catalogs, profiles, filters: {}, keyword: p.title, title: p.title, creator, versioning: documents.versioning });
  return empty ? null : plan;
}

export interface PoamDraft {
  poam: PlanOfActionAndMilestones;
  /** The changes, for the history, when the system has a POA&M: that one is changed (ADR-0101 §1). */
  changes?: string;
  /** The controls the changes are about. */
  about?: Set<string>;
}

export async function poamOf(p: DocumentProposal): Promise<PoamDraft | null> {
  const record = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').get(p.document.uuid);
  if (!record) return null;
  const [plans, ssps, index] = await Promise.all([
    ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll(),
    ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    loadWorkspaceIndex(),
  ]);
  const ssp = sspOfResults(record.artifact, plans, ssps);
  const actions = ssp && (await loadActions(ssp.uuid));
  const newest = actions?.poams.at(-1);
  if (actions && newest) {
    // What is about an item of an older POA&M is left to the page of the system's actions.
    const changes = actions.changes.filter((c) => c.results.uuid === record.uuid && (c.item?.poam ?? newest.uuid) === newest.uuid);
    return changes.length === 0 ? null : { poam: changes.reduce(withActionChange, newest.artifact), changes: describeChanges(changes, []), about: new Set(changes.map((c) => c.controlId)) };
  }
  const poam = await draftPoam(record, { plans, ssps, factsOf: controlFactsOf(index) });
  return typeof poam === 'string' ? null : { poam };
}
