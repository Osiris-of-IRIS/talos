/**
 * The latest finding per control over any number of audits, shared by the POA&M (ADR-0059 §1) and the
 * dashboard (ADR-0060 §1). A finding's date is its observation's `collected`, else its result's `start`.
 * On the same instant the later audit counts, but within one audit a failure is never hidden by a pass.
 * O(findings). Pure. Decision IDs: ADR-0059, ADR-0060, ADR-0058.
 */
import type { AssessmentResult, AssessmentResults, Finding, Observation } from '@/models/assessmentResults';
import { TALOS_PROP, getTalosProp } from '@/models/talosProps';
import { normalizeControlIdKey } from './catalogResolution';

export interface DatedFinding {
  /** The assessed control, or undefined for a document made elsewhere (no TALOS prop). */
  controlId?: string;
  finding: Finding;
  /** The finding's observations, from its own result. */
  observations: Observation[];
  /** OSCAL date-time the finding dates from. */
  date: string;
}

function instant(date: string): number {
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Keyed by the normalized control id, else by the finding's target. */
export function latestFindings(documents: readonly AssessmentResults[]): Map<string, DatedFinding> {
  const latest = new Map<string, DatedFinding & { at: number; result: AssessmentResult }>();
  for (const result of documents.flatMap((d) => d.results)) {
    const byUuid = new Map((result.observations ?? []).map((o) => [o.uuid, o]));
    for (const finding of result.findings ?? []) {
      const controlId = getTalosProp(finding.props, TALOS_PROP.assessedControl);
      const observations = (finding.relatedObservations ?? []).flatMap((r) => byUuid.get(r.observationUuid) ?? []);
      const date = observations[0]?.collected || result.start;
      const at = instant(date);
      const key = controlId ? normalizeControlIdKey(controlId) : `target:${finding.target.targetId}`;
      const prev = latest.get(key);
      if (prev && at < prev.at) continue;
      const hidesFailure =
        prev?.result === result && at === prev.at && prev.finding.target.status.state === 'not-satisfied';
      if (!hidesFailure) latest.set(key, { controlId, finding, observations, date, at, result });
    }
  }
  return latest;
}
