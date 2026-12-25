/**
 * Decisions of a person about an action (ADR-0101 §4, §5): closed with proof, or the risk accepted until a day. Only these
 * and the approval of the management (`riskApproval.ts`) set the two statuses. Who, why and until when stand in the risk's log. Pure. Decision IDs: ADR-0101, ADR-0103, ADR-0099.
 */
import { UserError } from '@/models/appMessage';
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { isRealDay } from '@/models/day';
import type { Party } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, PoamItem, RiskLogEntry } from '@/models/poam';
import { withRole } from '@/models/roles';
import { ACCEPTED, CLOSED, poamItemKey, controlOfItem, setRiskStatus, withRisk } from './poamState';

export const RISK_OWNER = 'risk-owner';
/** The management of the institution, who answers for what remains (ADR-0103 §4). */
export const MANAGEMENT = 'authorizing-official';
export type Decider = typeof RISK_OWNER | typeof MANAGEMENT;
/** Text of the document, not translated. */
const TITLES: Record<Decider, string> = { [RISK_OWNER]: 'Risk owner', [MANAGEMENT]: 'Management (authorizing official)' };

function changed(poam: PlanOfActionAndMilestones, key: string, change: (next: PlanOfActionAndMilestones, item: PoamItem) => void): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  const item = next.poamItems.find((it, i) => poamItemKey(it, i) === key) ?? next.poamItems.find((it) => controlOfItem(it) === key);
  if (item) change(next, item);
  return next;
}

export interface Proof {
  proof: string;
  href: string;
  /** `YYYY-MM-DD` */
  day: string;
}

/** @throws UserError without a text or a link. */
export function closeItem(poam: PlanOfActionAndMilestones, key: string, { proof, href, day }: Proof): PlanOfActionAndMilestones {
  const [text, link] = [proof.trim(), href.trim()];
  if (!text && !link) throw new UserError('action-no-proof', {}, 'An action is closed with a text or a link as proof.');
  return changed(poam, key, (next, item) =>
    setRiskStatus(withRisk(next, item), CLOSED, {
      title: 'Closed',
      ...(text ? { description: text } : {}),
      start: `${day}T00:00:00Z`,
      ...(link ? { links: [{ href: link, rel: 'evidence' }] } : {}),
    }),
  );
}

export interface AcceptanceInput {
  by: Party;
  /** In what role; the risk owner if not said. */
  role?: Decider;
  reason: string;
  until: string;
  day: string;
}

/** Puts the person and their role into the document, one person of a name; returns who made an entry in a log. Changes `poam`. */
export function signedBy(poam: PlanOfActionAndMilestones, party: Party, roleId: Decider): NonNullable<RiskLogEntry['loggedBy']> {
  const known = poam.metadata.parties?.find((p) => p.uuid === party.uuid || (p.type === 'person' && p.name === party.name));
  const metadata = withRole(poam.metadata, { id: roleId, title: TITLES[roleId] });
  poam.metadata = known ? metadata : { ...metadata, parties: [...(metadata.parties ?? []), party] };
  return [{ partyUuid: known?.uuid ?? party.uuid, roleId }];
}

/** @throws UserError when the person, the reason or a later day is missing. */
export function acceptRisk(poam: PlanOfActionAndMilestones, key: string, { by, role = RISK_OWNER, reason, until, day }: AcceptanceInput): PlanOfActionAndMilestones {
  if (!by.name?.trim() || !reason.trim() || !isRealDay(until) || until <= day)
    throw new UserError('risk-acceptance-incomplete', {}, 'A risk is accepted by a person, with a reason, and until a later day.');
  return changed(poam, key, (next, item) => {
    setRiskStatus(withRisk(next, item), ACCEPTED, {
      title: 'Risk accepted',
      description: reason.trim(),
      start: `${day}T00:00:00Z`,
      end: `${until}T23:59:59Z`,
      loggedBy: signedBy(next, by, role),
    });
  });
}

/**
 * Why the risk of not meeting this control cannot be accepted here. BSI does not allow it for a MUSS (300-1, 4.1.2), and leaves it to the
 * management for a SOLLTE, after a risk analysis (`riskApproval.ts`); without the control nobody can tell which it is. `namesControl`:
 * false for an item from elsewhere.
 */
export function whyNotAcceptable(namesControl: boolean, control: Control | undefined): 'must' | 'management' | 'unknown-control' | undefined {
  if (!control) return namesControl ? 'unknown-control' : undefined;
  const verbs = attributeValues(control, 'modalVerb');
  return verbs.includes('MUSS') ? 'must' : verbs.includes('SOLLTE') ? 'management' : undefined;
}
