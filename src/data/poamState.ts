/**
 * The state of a POA&M item, which is that of its risk (ADR-0059 §3, ADR-0101): open, closed, or accepted until a day. Decisions stand
 * in the risk's log. Shared by the rows, the decisions and the upkeep. Pure. Decision IDs: ADR-0101, ADR-0103, ADR-0059.
 */
import type { PlanOfActionAndMilestones, PoamItem, Risk, RiskLogEntry, RiskResponse } from '@/models/poam';
import { TALOS_PROP, getTalosProp } from '@/models/talosProps';
import { nowTimestamp } from '@/models/timestamps';

export const ACCEPTED = 'deviation-approved';
export const CLOSED = 'closed';
/** Submitted to the management (ADR-0103). */
export const REQUESTED = 'deviation-requested';

export type ItemState = 'open' | 'accepted' | 'closed';
/** Who accepted a risk, why, and the last day it holds (`YYYY-MM-DD`). */
export interface Acceptance {
  until: string;
  by: string;
  reason: string;
}

/** An item's key for edits: its uuid, else its position. */
export const poamItemKey = (item: PoamItem, index: number): string => item.uuid ?? `#${index}`;

/** The control a TALOS-made item is about. */
export const controlOfItem = (item: PoamItem): string | undefined => getTalosProp(item.props, TALOS_PROP.assessedControl);

/** The number of a risk of the register (ADR-0114 §3); undefined for any other item. */
export const riskNumberOf = (item: PoamItem): string | undefined => getTalosProp(item.props, TALOS_PROP.riskNumber);

export function riskOf(poam: PlanOfActionAndMilestones, item: PoamItem): Risk | undefined {
  const id = item.relatedRisks?.[0]?.riskUuid;
  return poam.risks?.find((r) => r.uuid === id);
}

/** The item's risk; an uploaded item without one gets it, so that status, due date and owner have a place. Changes `poam`. */
export function withRisk(poam: PlanOfActionAndMilestones, item: PoamItem): Risk {
  const known = riskOf(poam, item);
  if (known) return known;
  const risk: Risk = { uuid: globalThis.crypto.randomUUID(), title: item.title, description: item.description, statement: item.description, status: 'open' };
  poam.risks = [...(poam.risks ?? []), risk];
  // The first related risk is the item's; one it names but the document lacks stays.
  item.relatedRisks = [{ riskUuid: risk.uuid }, ...(item.relatedRisks ?? [])];
  return risk;
}

/**
 * The last acceptance, also one that has ended. It holds while the next one is asked for (ADR-0103 §5); any other change of the status
 * ends it, and one without an end, from elsewhere, is none.
 */
export function lastAcceptance(risk: Risk | undefined): RiskLogEntry | undefined {
  if (risk?.status !== ACCEPTED && risk?.status !== REQUESTED) return undefined;
  let last: RiskLogEntry | undefined;
  for (const entry of risk.riskLog?.entries ?? []) {
    if (entry.statusChange === ACCEPTED) last = entry.end ? entry : undefined;
    else if (entry.statusChange && entry.statusChange !== REQUESTED) last = undefined;
  }
  return last;
}

export function acceptanceOf(poam: PlanOfActionAndMilestones, risk: Risk | undefined): Acceptance | undefined {
  const entry = lastAcceptance(risk);
  if (!entry) return undefined;
  return { until: entry.end!.slice(0, 10), by: loggedBy(poam, entry), reason: entry.description || entry.remarks || '' };
}

/** The name of who made an entry, '' if the document does not say. */
export const loggedBy = (poam: PlanOfActionAndMilestones, entry: RiskLogEntry | undefined): string =>
  poam.metadata.parties?.find((p) => p.uuid === entry?.loggedBy?.[0]?.partyUuid)?.name ?? '';

export function itemState(risk: Risk | undefined, today: string): ItemState {
  if (risk?.status === CLOSED) return 'closed';
  const until = lastAcceptance(risk)?.end;
  return until && until.slice(0, 10) >= today ? 'accepted' : 'open';
}

/** The day since which it is overdue: the end of the acceptance, else its deadline. */
export function overdueSince(risk: Risk | undefined, today: string): string | undefined {
  if (!risk || itemState(risk, today) !== 'open') return undefined;
  const day = (lastAcceptance(risk)?.end ?? risk.deadline)?.slice(0, 10);
  return day && day < today ? day : undefined;
}

/** An empty plan for a risk, with the task that names who does it. Text of the document, not translated. */
export const plannedRemediation = (title: string): RiskResponse => ({
  uuid: globalThis.crypto.randomUUID(),
  lifecycle: 'planned',
  title: `Remediation: ${title}`,
  description: '',
  tasks: [{ uuid: globalThis.crypto.randomUUID(), type: 'action', title: `Remediate: ${title}` }],
});

/** What to write into the log beside the status. */
export type LogText = Pick<RiskLogEntry, 'title' | 'description' | 'start' | 'end' | 'links' | 'loggedBy' | 'props' | 'remarks'>;
const decided = (status: string) => status === CLOSED || status === ACCEPTED;

/** Changes `risk`. */
export function addLogEntry(risk: Risk, entry: Omit<RiskLogEntry, 'uuid' | 'start'> & { start: string }): void {
  (risk.riskLog ??= { entries: [] }).entries.push({ uuid: globalThis.crypto.randomUUID(), ...entry });
}

/**
 * Sets the status; a decision, and taking one or a request for one back, is an entry in the log: without it an old acceptance would come back. `entry`: what to write there. Changes `risk`.
 * The remediation is completed when the action is closed.
 */
export function setRiskStatus(risk: Risk, status: string, entry?: LogText): void {
  const reopened = decided(risk.status) && !decided(status);
  const takenBack = risk.status === REQUESTED && status !== REQUESTED && !decided(status);
  const written: LogText | undefined = entry ?? (reopened || takenBack ? { title: 'Open again', start: nowTimestamp() } : undefined);
  if (written) addLogEntry(risk, { ...written, statusChange: status });
  const response = risk.remediations?.[0];
  if (response && status === CLOSED && entry) response.lifecycle = 'completed';
  if (response && reopened && response.lifecycle === 'completed') response.lifecycle = 'planned';
  risk.status = status;
}
