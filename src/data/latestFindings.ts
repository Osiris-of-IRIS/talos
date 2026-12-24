/**
 * The latest finding per control over any number of audits, shared by the POA&M (ADR-0059 §1) and the
 * dashboard (ADR-0060 §1). A finding's date is its observation's `collected`, else its result's `start`.
 * On the same instant the later audit counts, but within one audit a failure is never hidden by a pass: callers pass the
 * documents in the order they were made (`inOrderMade`). No finding is newer than its document: a date after the document was
 * last saved counts as that day (ADR-0060 §3). O(findings). Pure. Decision IDs: ADR-0059, ADR-0060, ADR-0058.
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

/** In the order they were made: audits often share a day, and the store returns them by their random uuid. */
export const inOrderMade = <R extends { createdAt: string }>(records: readonly R[]): R[] =>
  [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

const DAY = 86_400_000;

/** `date`, or the day the document was saved when `date` lies after it; one day of tolerance for other time zones. */
function plausible(date: string, lastModified: string | undefined): string {
  const saved = Date.parse(lastModified ?? '');
  if (Number.isNaN(saved) || instant(date) <= saved + DAY) return date;
  return `${new Date(saved).toISOString().slice(0, 10)}T00:00:00Z`;
}

function instant(date: string): number {
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Keyed by the normalized control id, else by the finding's target. */
export function latestFindings(documents: readonly AssessmentResults[]): Map<string, DatedFinding> {
  const latest = new Map<string, DatedFinding & { at: number; result: AssessmentResult }>();
  for (const { result, saved } of documents.flatMap((d) => d.results.map((r) => ({ result: r, saved: d.metadata.lastModified })))) {
    const byUuid = new Map((result.observations ?? []).map((o) => [o.uuid, o]));
    for (const finding of result.findings ?? []) {
      const controlId = getTalosProp(finding.props, TALOS_PROP.assessedControl);
      const observations = (finding.relatedObservations ?? []).flatMap((r) => byUuid.get(r.observationUuid) ?? []);
      const date = plausible(observations[0]?.collected || result.start, saved);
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
