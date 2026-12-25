/**
 * The state of a POA&M item, which is that of its risk (ADR-0059 §3, ADR-0101): open, closed, or accepted until a day. Decisions stand
 * in the risk's log. Shared by the rows, the decisions and the upkeep. Pure. Decision IDs: ADR-0101, ADR-0059.
 */
import type { PlanOfActionAndMilestones, PoamItem, Risk, RiskLogEntry } from '@/models/poam';
import { TALOS_PROP, getTalosProp } from '@/models/talosProps';
import { nowTimestamp } from '@/models/timestamps';

export const ACCEPTED = 'deviation-approved';
export const CLOSED = 'closed';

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

const lastAcceptance = (risk: Risk): RiskLogEntry | undefined => risk.riskLog?.entries.filter((e) => e.statusChange === ACCEPTED && e.end).at(-1);

/** Only while the risk has that status; one without an end, from elsewhere, is none. */
export function acceptanceOf(poam: PlanOfActionAndMilestones, risk: Risk | undefined): Acceptance | undefined {
  const entry = risk?.status === ACCEPTED ? lastAcceptance(risk) : undefined;
  if (!entry) return undefined;
  const by = poam.metadata.parties?.find((p) => p.uuid === entry.loggedBy?.[0]?.partyUuid);
  return { until: entry.end!.slice(0, 10), by: by?.name ?? '', reason: entry.description ?? '' };
}

export function itemState(risk: Risk | undefined, today: string): ItemState {
  if (risk?.status === CLOSED) return 'closed';
  const until = risk?.status === ACCEPTED ? lastAcceptance(risk)?.end : undefined;
  return until && until.slice(0, 10) >= today ? 'accepted' : 'open';
}

/** The day since which it is overdue: the end of the acceptance, else its deadline. */
export function overdueSince(risk: Risk | undefined, today: string): string | undefined {
  if (!risk || itemState(risk, today) !== 'open') return undefined;
  const day = ((risk.status === ACCEPTED && lastAcceptance(risk)?.end) || risk.deadline)?.slice(0, 10);
  return day && day < today ? day : undefined;
}

/** What to write into the log beside the status. */
type LogText = Pick<RiskLogEntry, 'title' | 'description' | 'start' | 'end' | 'links' | 'loggedBy'>;
const decided = (status: string) => status === CLOSED || status === ACCEPTED;

/**
 * Sets the status; a decision, and taking one back, is an entry in the log. `entry`: what to write there. Changes `risk`.
 * The remediation is completed when the action is closed.
 */
export function setRiskStatus(risk: Risk, status: string, entry?: LogText): void {
  const reopened = decided(risk.status) && !decided(status);
  const written = entry ?? (reopened ? { title: 'Open again', start: nowTimestamp() } : undefined);
  if (written) (risk.riskLog ??= { entries: [] }).entries.push({ uuid: globalThis.crypto.randomUUID(), ...written, statusChange: status });
  const response = risk.remediations?.[0];
  if (response && status === CLOSED && entry) response.lifecycle = 'completed';
  if (response && reopened && response.lifecycle === 'completed') response.lifecycle = 'planned';
  risk.status = status;
}
