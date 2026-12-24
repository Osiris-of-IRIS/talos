/**
 * Dashboard Assessment State (ADR-0060; ticket #11d; PO Q5 2026-12-20). Pure.
 *
 * Per SSP, each still-required control (ADR-0055) falls in one bucket by its **latest finding** across
 * every results document of that SSP (results → plan → SSP, ADR-0058):
 *   satisfied / not-satisfied — that finding is at most `months` old (the setting, default 12);
 *   outdated — it is older; never — the control has none.
 * "Not applicable" and additional controls are left out unless they currently fail (ADR-0079 §1, ADR-0098); what the SSP
 * lacks of its baseline was never assessed.
 * Which finding is the latest: `latestFindings`. Plus the SSP's open and overdue POA&M items (`import-ssp`, ADR-0059). "N months back" is a calendar rule clamped to the end
 * of the month. O(SSPs + requirements + findings + items),
 * plus one lookup of the plan and SSP per results document.
 * Decision IDs: ADR-0060, ADR-0034, ADR-0055, ADR-0058, ADR-0059, ADR-0079.
 */
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { normalizeControlIdKey } from '@/data/catalogResolution';
import { percentOf } from '@/shared/ring/geometry';
import { latestFindings } from '@/data/latestFindings';
import { resultsBySsp, sspOfPoam } from '@/data/assessedSsp';
import type { SspRequirements } from '@/data/sspRequirements';
import { controlStatus } from '@/models/implementationStatus';
import { poamSummary } from '@/data/poamGeneration';

export const ASSESSMENT_BUCKETS = ['satisfied', 'not-satisfied', 'outdated', 'never'] as const;
export type AssessmentBucket = (typeof ASSESSMENT_BUCKETS)[number];
type Counts = Record<AssessmentBucket, number>;

export interface AssessmentSspRow {
  uuid: string;
  title: string;
  counts: Counts;
  total: number;
  /** Share of controls with a current finding (satisfied or not), 0–100; 100 means all, 0 none (ADR-0076). */
  currentPercent: number;
  /** `YYYY-MM-DD` of the newest finding, '' when none. */
  lastAssessed: string;
  poam: { open: number; overdue: number };
  /** Uuids of the documents these numbers come from (ADR-0078); a POA&M maybe with closed items only. */
  documents: { results: string[]; poams: string[] };
}

export interface AssessmentState {
  cutoff: string;
  totals: Counts;
  bySsp: AssessmentSspRow[];
}

export interface AssessmentStateParams {
  ssps: readonly StoredArtifact<SystemSecurityPlan>[];
  isRequired: (ssp: StoredArtifact<SystemSecurityPlan>, controlId: string) => boolean;
  /** Which controls are only additional, and which the SSP lacks (ADR-0098); without it none. */
  requirementsOf?: (ssp: StoredArtifact<SystemSecurityPlan>) => SspRequirements | undefined;
  results: readonly StoredArtifact<AssessmentResults>[];
  plans: readonly StoredArtifact<AssessmentPlan>[];
  poams: readonly StoredArtifact<PlanOfActionAndMilestones>[];
  months: number;
  /** `YYYY-MM-DD`. */
  today: string;
}

/** `today` minus `months` calendar months, the day clamped to the target month's length. */
export function monthsBefore(today: string, months: number): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12; // 0-based
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, days))}`;
}

const empty = (): Counts => ({ satisfied: 0, 'not-satisfied': 0, outdated: 0, never: 0 });

export function computeAssessmentState(params: AssessmentStateParams): AssessmentState {
  const cutoff = monthsBefore(params.today, params.months);

  // Latest finding per SSP and control.
  const documents = resultsBySsp(params.results, params.plans, params.ssps);
  const latest = new Map([...documents].map(([sspUuid, docs]) => [sspUuid, latestFindings(docs.map((d) => d.artifact))]));

  // POA&M counts per SSP.
  const poamBySsp = new Map<string, { open: number; overdue: number; uuids: string[] }>();
  for (const record of params.poams) {
    const poam = record.artifact;
    const ssp = sspOfPoam(poam, params.ssps);
    if (!ssp) continue;
    const s = poamSummary(poam, params.today);
    const acc = poamBySsp.get(ssp.uuid) ?? { open: 0, overdue: 0, uuids: [] };
    poamBySsp.set(ssp.uuid, { open: acc.open + s.open, overdue: acc.overdue + s.overdue, uuids: [...acc.uuids, record.uuid] });
  }

  const totals = empty();
  const bySsp: AssessmentSspRow[] = params.ssps.map((ssp) => {
    const counts = empty();
    const perSsp = latest.get(ssp.uuid);
    const requirements = params.requirementsOf?.(ssp);
    let lastAssessed = '';
    for (const r of ssp.artifact.controlImplementation?.implementedRequirements ?? []) {
      if (!params.isRequired(ssp, r.controlId)) continue;
      const finding = perSsp?.get(normalizeControlIdKey(r.controlId));
      const bucket: AssessmentBucket = !finding
        ? 'never'
        : finding.date.slice(0, 10) < cutoff
          ? 'outdated'
          : finding.finding.target.status.state === 'satisfied'
            ? 'satisfied'
            : 'not-satisfied';
      const day = finding?.date.slice(0, 10) ?? '';
      if (day > lastAssessed) lastAssessed = day;
      // Left out like in the share implemented; but a current failure is never hidden (ADR-0079 §1).
      const leftOut = requirements?.isAdditional(r.controlId) || (requirements?.statusOf(r) ?? controlStatus(r)) === 'not-applicable';
      if (bucket !== 'not-satisfied' && leftOut) continue;
      counts[bucket]++;
    }
    counts.never += requirements?.missingCounted.length ?? 0;
    for (const bucket of ASSESSMENT_BUCKETS) totals[bucket] += counts[bucket];
    const total = ASSESSMENT_BUCKETS.reduce((n, b) => n + counts[b], 0);
    const poams = poamBySsp.get(ssp.uuid);
    const current = counts.satisfied + counts['not-satisfied'];
    return {
      uuid: ssp.uuid,
      title: ssp.artifact.metadata.title,
      counts,
      total,
      currentPercent: percentOf(current, total) ?? 0,
      lastAssessed,
      poam: { open: poams?.open ?? 0, overdue: poams?.overdue ?? 0 },
      documents: { results: (documents.get(ssp.uuid) ?? []).map((r) => r.uuid), poams: poams?.uuids ?? [] },
    };
  });
  return { cutoff, totals, bySsp };
}
