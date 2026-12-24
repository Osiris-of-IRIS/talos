/**
 * Management Dashboard — Control Coverage aggregation (ADR-0034, DASH-002). Pure, no React/
 * Recharts import. A control counts by its least complete status (`controlStatus`). Requirements whose
 * control was removed or withdrawn are not counted (ADR-0055 §5).
 */
import type { SspRequirements } from '@/data/sspRequirements';
import type { StoredArtifact } from '@/data/db';
import { CONTROL_STATUSES, controlStatus, type ControlStatus } from '@/models/implementationStatus';
import type { SystemSecurityPlan, SspImplementedRequirement } from '@/models/ssp';

export type CoverageCounts = Record<ControlStatus, number>;

export interface SspControlCoverage {
  uuid: string;
  title: string;
  counts: CoverageCounts;
  total: number;
  /** Controls the baseline asks for and the SSP lacks: counted as unspecified (ADR-0098 §1). */
  missing: number;
  /** Above the level this system needs; in no other number here (ADR-0098 §2). */
  additional: { implemented: number; total: number };
}

export interface ControlCoverageSummary {
  workspaceTotals: CoverageCounts;
  bySsp: SspControlCoverage[];
  /** Requirements left out of every count: control removed or withdrawn (ADR-0055). */
  notRequired: number;
}

function zeroCounts(): CoverageCounts {
  return Object.fromEntries(CONTROL_STATUSES.map((b) => [b, 0])) as CoverageCounts;
}

/** What counts as implemented, wherever a share is shown (ADR-0076 §1): not applicable is left out. */
export const implementationShare = ({ counts, total }: Pick<SspControlCoverage, 'counts' | 'total'>) => ({
  implemented: counts.implemented,
  partly: counts.partial + counts.alternative,
  total: total - counts['not-applicable'],
});

/** Workspace-wide totals + one row per SSP (ADR-0034 — a totals-only view isn't enough for a
 * manager comparing systems). O(SSPs × requirements × by-components), a single linear pass. */
export function computeControlCoverage(
  ssps: StoredArtifact<SystemSecurityPlan>[],
  isRequired: (
    ssp: StoredArtifact<SystemSecurityPlan>,
    requirement: SspImplementedRequirement,
  ) => boolean = () => true,
  requirementsOf: (ssp: StoredArtifact<SystemSecurityPlan>) => SspRequirements | undefined = () => undefined,
): ControlCoverageSummary {
  const workspaceTotals = zeroCounts();
  let notRequired = 0;
  const bySsp: SspControlCoverage[] = ssps.map((record) => {
    const counts = zeroCounts();
    const all = record.artifact.controlImplementation?.implementedRequirements ?? [];
    const requirements = all.filter((r) => isRequired(record, r));
    notRequired += all.length - requirements.length;
    const own = requirementsOf(record);
    const additional = { implemented: 0, total: 0 };
    for (const requirement of requirements) {
      const bucket = own ? own.statusOf(requirement) : controlStatus(requirement);
      if (own?.isAdditional(requirement.controlId)) {
        if (bucket === 'not-applicable') continue;
        additional.total += 1;
        if (bucket === 'implemented') additional.implemented += 1;
      } else counts[bucket] += 1;
    }
    const missing = own?.missingCounted.length ?? 0;
    counts.unspecified += missing;
    for (const bucket of CONTROL_STATUSES) workspaceTotals[bucket] += counts[bucket];
    const total = CONTROL_STATUSES.reduce((n, bucket) => n + counts[bucket], 0);
    return { uuid: record.uuid, title: record.artifact.metadata.title, counts, total, missing, additional };
  });

  return { workspaceTotals, bySsp, notRequired };
}
