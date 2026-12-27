/**
 * Management Dashboard — Risk Coverage aggregation (ADR-0035, DASH-001). Pure, no React/Recharts
 * import. Coverage is computed independently per SSP (a threat can be fully handled by one
 * system and unaddressed by another — a global "OK anywhere" number would hide that gap), and only from the controls that
 * SSP has to meet (ADR-0098 §5); the workspace-wide figure is an average across SSPs, not a raw sum or a global best-case bucket.
 */
import type { FailedControls } from '@/data/assessedSsp';
import type { SspRequirements } from '@/data/sspRequirements';
import { buildThreatToControlsIndex, metControls, type MetControls, type TaggedControl } from '@/data/threatControls';
import { SECURITY_LEVEL_NORMAL } from '@/models/controlAttributes';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ThreatCatalogEntry } from '@/models/threatCatalog';

export const RISK_BUCKETS = ['unmapped', 'uncovered', 'partial', 'baseline', 'full'] as const;
export type RiskBucket = (typeof RISK_BUCKETS)[number];
export const RISK_BUCKET_LABEL_KEY: Record<RiskBucket, string> = {
  unmapped: 'dashboard_risk_status_unmapped',
  uncovered: 'dashboard_risk_status_uncovered',
  partial: 'dashboard_risk_status_partial',
  baseline: 'dashboard_risk_status_baseline',
  full: 'dashboard_risk_status_full',
};
export type RiskCounts = Record<RiskBucket, number>;

export interface SspRiskCoverage {
  uuid: string;
  title: string;
  counts: RiskCounts;
  total: number;
}

export interface ThreatCoverage {
  id: string;
  title: string;
  /** Controls that name it, each once over all catalogs. */
  controls: number;
  /** Every catalog that has one of them. */
  catalogs: { uuid: string; title: string }[];
  /** SSPs per bucket. */
  ssps: RiskCounts;
  /** The same SSPs by name (ADR-0035 §4b). */
  systems: Record<RiskBucket, { uuid: string; title: string }[]>;
}

export interface RiskCoverageSummary {
  /** sum(per-SSP count) / number of SSPs, per bucket — an average risk posture per SSP, not a
   * raw sum (ADR-0035). Zero when there are no SSPs. */
  workspaceAverages: RiskCounts;
  /** SSPs left out of the average: none of their controls names a threat. */
  withoutThreats: number;
  bySsp: SspRiskCoverage[];
  /** The worst first; at the end the threats no control names (ADR-0035 §4a). */
  byThreat: ThreatCoverage[];
}

function zeroCounts(): RiskCounts {
  return Object.fromEntries(RISK_BUCKETS.map((b) => [b, 0])) as RiskCounts;
}

/** The more SSPs leave it open, the further up; then BSI's numbers. */
function worstFirst(a: ThreatCoverage, b: ThreatCoverage): number {
  if ((a.controls === 0) !== (b.controls === 0)) return a.controls === 0 ? 1 : -1;
  for (const bucket of ['uncovered', 'partial', 'baseline'] as const) {
    if (a.ssps[bucket] !== b.ssps[bucket]) return b.ssps[bucket] - a.ssps[bucket];
  }
  return a.id.localeCompare(b.id, 'de', { numeric: true });
}

/** One threat's bucket within one SSP (ADR-0035's fixed priority order). */
function threatBucketForSsp(
  all: TaggedControl[],
  met: MetControls,
): RiskBucket {
  const isOk = (c: TaggedControl) => c.keys.some((key) => met.get(key));
  const tagged = all.filter((c) => c.keys.some((key) => met.has(key)));
  if (tagged.length === 0) return 'unmapped';

  const okControls = tagged.filter(isOk);
  if (okControls.length === tagged.length) return 'full';

  const normalLevelControls = tagged.filter((c) => c.secLevel === SECURITY_LEVEL_NORMAL);
  if (
    normalLevelControls.length > 0 &&
    normalLevelControls.every(isOk)
  ) {
    return 'baseline';
  }

  return okControls.length > 0 ? 'partial' : 'uncovered';
}

/** Workspace-wide risk coverage: one bucket per threat per SSP, plus the cross-SSP average
 * (ADR-0035 — never a raw sum, never a global "covered anywhere" number). */
export function computeRiskCoverage(
  threats: ThreatCatalogEntry[],
  catalogs: StoredArtifact<Catalog>[],
  ssps: StoredArtifact<SystemSecurityPlan>[],
  requirementsOf: (ssp: StoredArtifact<SystemSecurityPlan>) => SspRequirements | undefined = () => undefined,
  failed: FailedControls = () => false,
): RiskCoverageSummary {
  const index = buildThreatToControlsIndex(catalogs);
  const byThreat = threats.map(
    (threat): ThreatCoverage => ({
      id: threat.id,
      title: threat.title,
      controls: index.controls.get(threat.id)?.length ?? 0,
      catalogs: (index.catalogs.get(threat.id) ?? []).map((c) => ({ uuid: c.uuid, title: c.artifact.metadata.title })),
      ssps: zeroCounts(),
      systems: { unmapped: [], uncovered: [], partial: [], baseline: [], full: [] },
    }),
  );

  const bySsp: SspRiskCoverage[] = ssps.map((record) => {
    const met = metControls(record, requirementsOf(record), failed);
    const counts = zeroCounts();
    for (const threat of byThreat) {
      const bucket = threatBucketForSsp(index.controls.get(threat.id) ?? [], met);
      counts[bucket] += 1;
      threat.ssps[bucket] += 1;
      threat.systems[bucket].push({ uuid: record.uuid, title: record.artifact.metadata.title });
    }
    return {
      uuid: record.uuid,
      title: record.artifact.metadata.title,
      counts,
      total: threats.length,
    };
  });

  // An SSP whose controls name no threat at all (NIST, ISO) says nothing about threats: it would only pull the average down.
  const speaking = bySsp.filter((row) => row.counts.unmapped < row.total);
  const averaged = speaking.length > 0 ? speaking : bySsp;
  const workspaceAverages = zeroCounts();
  if (averaged.length > 0) {
    for (const row of averaged) {
      for (const bucket of RISK_BUCKETS) workspaceAverages[bucket] += row.counts[bucket];
    }
    for (const bucket of RISK_BUCKETS) workspaceAverages[bucket] /= averaged.length;
  }

  return { workspaceAverages, withoutThreats: bySsp.length - averaged.length, bySsp, byThreat: byThreat.sort(worstFirst) };
}
