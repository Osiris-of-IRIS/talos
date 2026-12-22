/**
 * Management Dashboard — Control Coverage aggregation (ADR-0034, DASH-002). Pure, no React/
 * Recharts import. A control counts by its least complete status (`controlStatus`). Requirements whose
 * control was removed or withdrawn are not counted (ADR-0055 §5).
 */
import type { StoredArtifact } from '@/data/db';
import { CONTROL_STATUSES, controlStatus, type ControlStatus } from '@/models/implementationStatus';
import type { SystemSecurityPlan, SspImplementedRequirement } from '@/models/ssp';

export type CoverageCounts = Record<ControlStatus, number>;

export interface SspControlCoverage {
  uuid: string;
  title: string;
  counts: CoverageCounts;
  total: number;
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
): ControlCoverageSummary {
  const workspaceTotals = zeroCounts();
  let notRequired = 0;
  const bySsp: SspControlCoverage[] = ssps.map((record) => {
    const counts = zeroCounts();
    const all = record.artifact.controlImplementation?.implementedRequirements ?? [];
    const requirements = all.filter((r) => isRequired(record, r));
    notRequired += all.length - requirements.length;
    for (const requirement of requirements) {
      const bucket = controlStatus(requirement);
      counts[bucket] += 1;
      workspaceTotals[bucket] += 1;
    }
    const total = requirements.length;
    return { uuid: record.uuid, title: record.artifact.metadata.title, counts, total };
  });

  return { workspaceTotals, bySsp, notRequired };
}
