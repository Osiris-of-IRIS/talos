/**
 * Keeps the actions of a system in line with its audits (ADR-0101 §1–§3): what to close, to open again and to add, and which known gaps
 * have no action yet. Only the latest finding per control counts, and only if it is news: not what the item already holds, and not
 * older than the last thing that happened to it. TALOS proposes, the user decides. O(findings + items + requirements). Pure.
 * Decision IDs: ADR-0101, ADR-0059, ADR-0060, ADR-0098.
 */
import type { AssessmentResults } from '@/models/assessmentResults';
import type { ControlStatus } from '@/models/implementationStatus';
import type { PlanOfActionAndMilestones, PoamItem } from '@/models/poam';
import { getReadableHeadline } from '@/models/readableId';
import type { SystemSecurityPlan } from '@/models/ssp';
import { normalizeControlIdKey } from './catalogResolution';
import type { StoredArtifact } from './db';
import { latestFindings, type DatedFinding } from './latestFindings';
import { addItems, addSource, linkFinding } from './poamGeneration';
import { CLOSED, controlOfItem, poamItemKey, riskOf, setRiskStatus, withRisk } from './poamState';
import type { SspRequirements } from './sspRequirements';

type StoredPoam = StoredArtifact<PlanOfActionAndMilestones>;

export interface ActionChange {
  kind: 'close' | 'reopen' | 'add';
  /** The same for the same change, however often it is worked out. */
  id: string;
  controlId: string;
  title: string;
  /** The day of the audit, `YYYY-MM-DD`. */
  day: string;
  found: DatedFinding;
  /** The results document the finding is from. */
  results: { uuid: string; title: string };
  /** The item it is about; none yet for `add`. */
  item?: { poam: string; key: string };
}

interface KnownItem {
  poam: StoredPoam;
  item: PoamItem;
  key: string;
}

/** The items of each control in all POA&Ms, in the order the documents were given. */
function itemsByControl(poams: readonly StoredPoam[]): Map<string, KnownItem[]> {
  const items = new Map<string, KnownItem[]>();
  for (const poam of poams)
    poam.artifact.poamItems.forEach((item, i) => {
      const control = controlOfItem(item);
      if (!control) return;
      const id = normalizeControlIdKey(control);
      items.set(id, [...(items.get(id) ?? []), { poam, item, key: poamItemKey(item, i) }]);
    });
  return items;
}

const isClosed = ({ poam, item }: KnownItem) => riskOf(poam.artifact, item)?.status === CLOSED;

/** The item holds this finding as it is now. */
const holds = ({ poam, item }: KnownItem, { finding }: DatedFinding) =>
  (item.relatedFindings ?? []).some(({ findingUuid }) => findingUuid === finding.uuid && poam.artifact.findings?.find((f) => f.uuid === findingUuid)?.target.status.state === finding.target.status.state);

/** The day of the last thing that happened to it: an audit it holds, or a decision. '' if nobody knows. */
function lastDay({ poam, item }: KnownItem): string {
  const observations = new Set((item.relatedObservations ?? []).map((o) => o.observationUuid));
  const audits = (poam.artifact.observations ?? []).filter((o) => observations.has(o.uuid)).map((o) => o.collected);
  const decisions = (riskOf(poam.artifact, item)?.riskLog?.entries ?? []).filter((e) => e.statusChange).map((e) => e.start);
  return [...audits, ...decisions].map((d) => (d ?? '').slice(0, 10)).sort().at(-1) ?? '';
}

/** `poams` and `results`: all of one SSP, in the order they were made (`inOrderMade`). */
export function actionChanges({ poams, results }: { poams: readonly StoredPoam[]; results: readonly StoredArtifact<AssessmentResults>[] }): ActionChange[] {
  const items = itemsByControl(poams);
  const documentOf = new Map(results.flatMap((r) => r.artifact.results.flatMap((x) => (x.findings ?? []).map((f) => [f, r] as const))));
  return [...latestFindings(results.map((r) => r.artifact)).values()].flatMap((found): ActionChange[] => {
    const controlId = found.controlId ?? found.finding.target.targetId;
    const day = found.date.slice(0, 10);
    const document = documentOf.get(found.finding)!;
    const change = (kind: ActionChange['kind'], known?: KnownItem): ActionChange => ({
      kind,
      id: [kind, known?.poam.uuid, known?.key, normalizeControlIdKey(controlId), found.finding.uuid].filter(Boolean).join('|'),
      controlId,
      title: found.finding.title,
      day,
      found,
      results: { uuid: document.uuid, title: document.artifact.metadata.title },
      ...(known ? { item: { poam: known.poam.uuid, key: known.key } } : {}),
    });
    const known = items.get(normalizeControlIdKey(controlId)) ?? [];
    const isNews = (k: KnownItem) => !holds(k, found) && day >= lastDay(k);
    const { state } = found.finding.target.status;
    if (state === 'satisfied') return known.filter((k) => !isClosed(k) && isNews(k)).map((k) => change('close', k));
    if (state !== 'not-satisfied') return [];
    if (known.length === 0) return [change('add')];
    return known.every((k) => isClosed(k) && isNews(k)) ? [change('reopen', known.at(-1))] : [];
  });
}

/** A copy of the POA&M with the change; one about an item of another POA&M changes nothing. */
export function withActionChange(poam: PlanOfActionAndMilestones, { kind, item: known, controlId, found, day, results }: ActionChange): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  if (kind === 'add') {
    addItems(next, [{ controlId, title: found.finding.title, description: found.finding.description, found }]);
  } else {
    const item = next.poamItems.find((it, i) => poamItemKey(it, i) === known?.key);
    if (!item) return poam;
    const risk = withRisk(next, item);
    linkFinding(next, item, risk, found);
    const entry = { description: found.finding.description, start: `${day}T00:00:00Z` };
    if (kind === 'close') setRiskStatus(risk, CLOSED, { title: 'Closed after a passed audit', ...entry });
    else {
      setRiskStatus(risk, 'open', { title: 'Open again after a failed audit', ...entry });
      // It was the date of the first attempt.
      delete risk.deadline;
      item.description = found.finding.description;
    }
  }
  addSource(next, results.uuid, results.title);
  return next;
}

export interface Gap {
  controlId: string;
  title: string;
  status: ControlStatus | 'missing';
  /** What the SSP says about it. */
  description: string;
  /** Selected at first: what nobody has answered yet, and what was closed before, is only offered. */
  suggested: boolean;
  /** A closed action of the control, to open again. */
  item?: ActionChange['item'];
}

const GAPS = new Set<string>(['planned', 'partial', 'unspecified']);

/** Controls the SSP has to meet and does not, without an action and without one an audit asks for. */
export function knownGaps(
  ssp: SystemSecurityPlan,
  requirements: SspRequirements,
  { poams, changes }: { poams: readonly StoredPoam[]; changes: readonly ActionChange[] },
): Gap[] {
  const items = itemsByControl(poams);
  const asked = new Set(changes.map((c) => normalizeControlIdKey(c.controlId)));
  const gap = (controlId: string, status: Gap['status'], title: string, description: string): Gap[] => {
    const id = normalizeControlIdKey(controlId);
    const known = items.get(id) ?? [];
    if (asked.has(id) || known.some((k) => !isClosed(k))) return [];
    const closed = known.at(-1);
    return [{ controlId, title, status, description, suggested: status !== 'unspecified' && !closed, ...(closed ? { item: { poam: closed.poam.uuid, key: closed.key } } : {}) }];
  };
  const present = ssp.controlImplementation.implementedRequirements.flatMap((r) => {
    const status = requirements.statusOf(r);
    if (!GAPS.has(status) || !requirements.isRequired(r.controlId) || requirements.isAdditional(r.controlId)) return [];
    const { control } = requirements.resolve(r.controlId);
    const description = (r.byComponents ?? []).map((b) => b.description?.trim()).filter(Boolean).join('\n\n');
    return gap(r.controlId, status, control ? getReadableHeadline(control) : r.controlId, description);
  });
  return [...present, ...requirements.missingCounted.flatMap((c) => gap(c.id, 'missing', getReadableHeadline(c), ''))];
}

/** A copy with an action for each gap, from `day` on; a closed action of the control is opened again. Text of the document, not translated. */
export function withGaps(poam: PlanOfActionAndMilestones, gaps: readonly Gap[], day: string): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  const start = `${day}T00:00:00Z`;
  for (const { controlId, title, status, description, item } of gaps) {
    const text = [status === 'missing' ? 'Not in the system security plan.' : `Status in the system security plan: ${status}.`, description].filter(Boolean).join('\n\n');
    const closed = item && next.poamItems.find((it, i) => poamItemKey(it, i) === item.key);
    if (closed) {
      const risk = withRisk(next, closed);
      setRiskStatus(risk, 'open', { title: 'Open again: not met yet', description: text, start });
      delete risk.deadline;
    } else {
      const [risk] = addItems(next, [{ controlId, title, description: text }]);
      setRiskStatus(risk!, 'open', { title: 'Added from the system security plan', start });
    }
  }
  return next;
}
