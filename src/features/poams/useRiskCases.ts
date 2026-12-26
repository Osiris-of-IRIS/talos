// Where the risks of a shown POA&M stand, also of a draft. Decision IDs: ADR-0103.
import { useMemo } from 'react';
import { sspOfPoam } from '@/data/assessedSsp';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { riskCases, type RiskCase } from '@/data/riskApproval';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { utcToday } from '@/models/day';
import { controlFinder } from './risks';

/** By item; empty until the catalogs are loaded. */
export function useRiskCases(poam: PlanOfActionAndMilestones | null | undefined, index: CatalogIndex | null, ssps: StoredArtifact<SystemSecurityPlan>[]): ReadonlyMap<string, RiskCase> {
  const controlOf = useMemo(() => (poam && index ? controlFinder(index, sspOfPoam(poam, ssps)) : undefined), [poam, index, ssps]);
  return useMemo(() => new Map(poam && controlOf ? riskCases(poam, { controlOf, today: utcToday() }).map((c) => [c.key, c]) : []), [poam, controlOf]);
}
