/**
 * Decisions of a person about an action (ADR-0101 §4, §5): closed with proof, or the risk accepted until a day. Nothing else sets these
 * two statuses. Who, why and until when stand in the risk's log. Pure. Decision IDs: ADR-0101, ADR-0099.
 */
import { UserError } from '@/models/appMessage';
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { isRealDay } from '@/models/day';
import type { Metadata, Party } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, PoamItem } from '@/models/poam';
import { withRole } from '@/models/roles';
import { ACCEPTED, CLOSED, poamItemKey, controlOfItem, setRiskStatus, withRisk } from './poamState';

export const RISK_OWNER = 'risk-owner';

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
  reason: string;
  until: string;
  day: string;
}

/** One person of a name per document. */
function withParty(metadata: Metadata, party: Party): { metadata: Metadata; uuid: string } {
  const known = metadata.parties?.find((p) => p.uuid === party.uuid || (p.type === 'person' && p.name === party.name));
  return known ? { metadata, uuid: known.uuid } : { metadata: { ...metadata, parties: [...(metadata.parties ?? []), party] }, uuid: party.uuid };
}

/** @throws UserError when the person, the reason or a later day is missing. */
export function acceptRisk(poam: PlanOfActionAndMilestones, key: string, { by, reason, until, day }: AcceptanceInput): PlanOfActionAndMilestones {
  if (!by.name?.trim() || !reason.trim() || !isRealDay(until) || until <= day)
    throw new UserError('risk-acceptance-incomplete', {}, 'A risk is accepted by a person, with a reason, and until a later day.');
  return changed(poam, key, (next, item) => {
    const { metadata, uuid } = withParty(withRole(next.metadata, { id: RISK_OWNER, title: 'Risk owner' }), by);
    next.metadata = metadata;
    setRiskStatus(withRisk(next, item), ACCEPTED, {
      title: 'Risk accepted',
      description: reason.trim(),
      start: `${day}T00:00:00Z`,
      end: `${until}T23:59:59Z`,
      loggedBy: [{ partyUuid: uuid, roleId: RISK_OWNER }],
    });
  });
}

/**
 * Why the risk of not meeting this control cannot be accepted. BSI does not allow it for a MUSS (300-1, 4.1.2); without the control
 * nobody can tell whether it is one. `namesControl`: false for an item from elsewhere.
 */
export function whyNotAcceptable(namesControl: boolean, control: Control | undefined): 'must' | 'unknown-control' | undefined {
  if (!control) return namesControl ? 'unknown-control' : undefined;
  return attributeValues(control, 'modalVerb').includes('MUSS') ? 'must' : undefined;
}
