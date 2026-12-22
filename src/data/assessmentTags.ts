/**
 * Assessment runs are tagged by a keyword (ADR-0045 `keywords`, PO Q1 2026-12-20): every plan of a
 * run — and later its results and POA&Ms (#11b/c) — carries the run's keyword, so they can be found,
 * filtered and downloaded together. Decision IDs: ADR-0057, ADR-0045, ADR-0027.
 */
import type { StoredArtifact } from './db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { getDocumentKeywords } from '@/models/documentProps';
import { ArtifactRepository } from './artifactRepository';
import { findReferenced } from './referenceResolution';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { AssessmentPlan } from '@/models/assessmentPlan';

/** The assessment-layer types a run's zip collects (results and POA&M stores are empty until #11b/c). */
export const ASSESSMENT_TYPES: readonly OscalArtifactType[] = [
  'assessmentPlan',
  'assessmentResults',
  'planOfActionAndMilestones',
];

export function keywordsOf(record: StoredArtifact<OscalArtifact>): string[] {
  return getDocumentKeywords(record.artifact.metadata?.props);
}

/** Every keyword used by `records`, sorted. */
export function distinctKeywords(records: readonly StoredArtifact<OscalArtifact>[]): string[] {
  return [...new Set(records.flatMap(keywordsOf))].sort((a, b) => a.localeCompare(b));
}

export function withKeyword<T extends OscalArtifact>(
  records: readonly StoredArtifact<T>[],
  keyword: string,
): StoredArtifact<T>[] {
  return keyword ? records.filter((r) => keywordsOf(r).includes(keyword)) : [...records];
}

/** Every stored assessment-layer artifact carrying `keyword`, for the run's zip. */
export async function loadTaggedAssessmentRecords(
  keyword: string,
): Promise<StoredArtifact<OscalArtifact>[]> {
  const all = await Promise.all(
    ASSESSMENT_TYPES.map((t) => ArtifactRepository.forType<OscalArtifact>(t).getAll()),
  );
  return withKeyword(all.flat(), keyword);
}

/** The SSP a plan assesses (`import-ssp`, ADR-0054 resolver), if it is in the workspace. */
export function resolvePlanSsp(
  plan: AssessmentPlan,
  ssps: readonly StoredArtifact<SystemSecurityPlan>[],
): StoredArtifact<SystemSecurityPlan> | undefined {
  return findReferenced({ href: plan.importSsp?.href, backMatter: plan.backMatter }, ssps);
}
