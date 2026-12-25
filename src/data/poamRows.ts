/**
 * The items of a POA&M as rows: read, edited and counted (ADR-0059 §3). An item's status and due date are those of its risk, its owner
 * is the responsible role of the first task of the remediation: any role (ADR-0099), or `poam-item-owner` for a person alone. Pure.
 * Decision IDs: ADR-0059, ADR-0099, ADR-0044.
 */
import type { Party } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, PoamItem, RemediationTask, Risk, RiskStatus } from '@/models/poam';
import { changeResponsible, peopleOf, withoutUnusedParties } from '@/models/responsible';
import { TALOS_PROP, getTalosProp } from '@/models/talosProps';
import { orderPoamEntries, type ControlFacts } from './poamOrder';

export const OWNER_ROLE_ID = 'poam-item-owner';

export interface PoamRow {
  /** The item's uuid, else `#<index>`: identifies the row for edits. */
  key: string;
  controlId: string;
  itemUuid: string;
  title: string;
  evidence: string;
  status: string;
  /** `YYYY-MM-DD`, '' when none. */
  due: string;
  owner: string;
  /** The role that answers for it; '' = only a person. */
  ownerRole: string;
  effort?: number;
  /** Required controls that are items of this POA&M too (they come first). */
  prerequisites: string[];
  related: string[];
  /** Part of a "requires" cycle: ordered by effort only. */
  cyclic: boolean;
}

const controlOf = (props: { name: string; value: string; ns?: string }[] | undefined) => getTalosProp(props, TALOS_PROP.assessedControl);

/** An item's key for edits: its uuid, else its position. */
export function poamItemKey(item: PoamItem, index: number): string {
  return item.uuid ?? `#${index}`;
}

function riskOf(poam: PlanOfActionAndMilestones, item: PoamItem): Risk | undefined {
  const id = item.relatedRisks?.[0]?.riskUuid;
  return poam.risks?.find((r) => r.uuid === id);
}

/** The first task of an item's remediation: it names the owner. */
export const poamTaskOf = (poam: PlanOfActionAndMilestones, item: PoamItem): RemediationTask | undefined => riskOf(poam, item)?.remediations?.[0]?.tasks?.[0];

/** The owner's role and name. `poam-item-owner` is what TALOS wrote before a role could be chosen (ADR-0099 §1). */
function ownerOf(poam: PlanOfActionAndMilestones, item: PoamItem): Pick<PoamRow, 'owner' | 'ownerRole'> {
  const entry = poamTaskOf(poam, item)?.responsibleRoles?.[0];
  const party = entry && peopleOf({ metadata: poam.metadata, list: [entry] }, entry)[0];
  return { owner: party?.name ?? '', ownerRole: entry && entry.roleId !== OWNER_ROLE_ID ? entry.roleId : '' };
}

/** Rows in the plan's order (prerequisites first, then effort); `factsOf` from the live catalog. */
export function poamRowsOf(
  poam: PlanOfActionAndMilestones,
  factsOf: (controlId: string) => ControlFacts | undefined,
): PoamRow[] {
  // Rows are keyed by item (an uploaded POA&M may have several items for one control, or no TALOS prop).
  const raw = poam.poamItems.map((item, i) => {
    const key = poamItemKey(item, i);
    const controlId = controlOf(item.props) ?? key;
    return { item, key, controlId, risk: riskOf(poam, item), facts: factsOf(controlId) };
  });
  const keysOfControl = new Map<string, string[]>();
  for (const r of raw)
    keysOfControl.set(r.controlId, [...(keysOfControl.get(r.controlId) ?? []), r.key]);
  const { order, cyclic } = orderPoamEntries(
    raw.map((r) => ({
      key: r.key,
      effort: r.facts?.effort,
      requires: (r.facts?.requires ?? []).flatMap((c) => keysOfControl.get(c) ?? []),
    })),
  );
  const byKey = new Map(raw.map((r) => [r.key, r]));
  return order.map((key) => {
    const { item, risk, facts, controlId } = byKey.get(key)!;
    return {
      key,
      controlId,
      itemUuid: item.uuid ?? '',
      title: item.title,
      evidence: item.description,
      status: (risk?.status as string) ?? 'open',
      due: risk?.deadline?.slice(0, 10) ?? '',
      ...ownerOf(poam, item),
      effort: facts?.effort,
      prerequisites: (facts?.requires ?? []).filter((r) => keysOfControl.has(r)),
      related: facts?.related ?? [],
      cyclic: cyclic.includes(key),
    };
  });
}

export interface PoamRowEdit {
  owner: string;
  ownerRole?: string;
  /** The role's name, for the document. */
  ownerRoleTitle?: string;
  /** The owner as TALOS knows them: the same party in every document (ADR-0100). */
  ownerParty?: Party;
  /** `YYYY-MM-DD` or '' for none. */
  due: string;
  status: RiskStatus | string;
}

/** A copy of `poam` with the item's owner, due date and status changed. */
export function withPoamRow(
  poam: PlanOfActionAndMilestones,
  controlId: string,
  edit: PoamRowEdit,
): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  // `controlId` may be a row key (item uuid or `#index`) or the control id of a TALOS-made item.
  const item =
    next.poamItems.find((it, i) => poamItemKey(it, i) === controlId) ??
    next.poamItems.find((it) => controlOf(it.props) === controlId);
  if (!item) return next;
  let risk = riskOf(next, item);
  if (!risk) {
    // An uploaded item without a risk: give it one, so status, due date and owner have a place.
    risk = {
      uuid: globalThis.crypto.randomUUID(),
      title: item.title,
      description: item.description,
      statement: item.description,
      status: 'open',
    };
    next.risks = [...(next.risks ?? []), risk];
    item.relatedRisks = [...(item.relatedRisks ?? []), { riskUuid: risk.uuid }];
  }
  risk.status = edit.status;
  if (edit.due) risk.deadline = `${edit.due}T23:59:59Z`;
  else delete risk.deadline;

  const response = (risk.remediations ??= [
    {
      uuid: globalThis.crypto.randomUUID(),
      lifecycle: 'planned',
      title: `Remediation: ${risk.title}`,
      description: '',
    },
  ])[0]!;
  const task = (response.tasks ??= [
    { uuid: globalThis.crypto.randomUUID(), type: 'action', title: `Remediate: ${risk.title}` },
  ])[0]!;
  // Somebody may have named more than this table shows: only a changed owner is written.
  const now = ownerOf(next, item);
  if (edit.owner.trim() === now.owner && (edit.ownerRole ?? '') === now.ownerRole) return next;
  const previous = task.responsibleRoles?.[0];
  const name = edit.owner.trim();
  const roleId = edit.ownerRole || (name ? OWNER_ROLE_ID : '');
  const others = (task.responsibleRoles ?? []).slice(1);
  if (!roleId) {
    if (others.length > 0) task.responsibleRoles = others;
    else delete task.responsibleRoles;
  } else {
    const party: Party | undefined = !name
      ? undefined
      : (next.metadata.parties?.find((p) => p.type === 'person' && p.name === name) ?? edit.ownerParty ?? { uuid: globalThis.crypto.randomUUID(), type: 'person', name });
    const title = roleId === OWNER_ROLE_ID ? 'POA&M item owner' : (edit.ownerRoleTitle ?? roleId);
    const { metadata, list } = changeResponsible({ metadata: next.metadata, list: undefined }, { id: roleId, title }, party ? [party] : [], 'roles');
    next.metadata = metadata;
    task.responsibleRoles = [...list, ...others];
  }
  const still = task.responsibleRoles?.[0]?.partyUuids ?? [];
  return withoutUnusedParties(next, (previous?.partyUuids ?? []).filter((uuid) => !still.includes(uuid)));
}

/** Items that are not closed although their deadline has passed. */
export function overdueItems(poam: PlanOfActionAndMilestones, today: string): { key: string; due: string }[] {
  return poam.poamItems.flatMap((item, i) => {
    const risk = riskOf(poam, item);
    const due = risk?.deadline?.slice(0, 10);
    return risk && risk.status !== 'closed' && due && due < today ? [{ key: item.uuid ?? poamItemKey(item, i), due }] : [];
  });
}

export interface PoamSummary {
  total: number;
  closed: number;
  /** Not closed. */
  open: number;
  /** Not closed and past its due date (`today`, `YYYY-MM-DD`). */
  overdue: number;
}

export function poamSummary(
  poam: PlanOfActionAndMilestones,
  today = new Date().toISOString().slice(0, 10),
): PoamSummary {
  const risks = poam.poamItems.map((item) => riskOf(poam, item));
  const closed = risks.filter((r) => r?.status === 'closed').length;
  const overdue = overdueItems(poam, today).length;
  return { total: poam.poamItems.length, closed, open: poam.poamItems.length - closed, overdue };
}

/** Apply only the changed fields to the item as it is in `poam` now (not as a table last drew it). */
export function withPoamRowPatch(
  poam: PlanOfActionAndMilestones,
  controlId: string,
  patch: Partial<PoamRowEdit>,
): PlanOfActionAndMilestones {
  const current = poamRowsOf(poam, () => undefined).find(
    (r) => r.key === controlId || r.controlId === controlId,
  );
  if (!current) return poam;
  return withPoamRow(poam, controlId, {
    owner: current.owner,
    ownerRole: current.ownerRole,
    due: current.due,
    status: current.status,
    ...patch,
  });
}
