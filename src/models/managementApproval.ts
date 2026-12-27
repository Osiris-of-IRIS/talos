/**
 * What the management approved as a whole (ADR-0114 §2): the method for risks (BSI 300-1, annex 3, 9), and the protection need of the processes
 * with their order (2.10). Each approval is an entry in OSCAL's `metadata.actions`, with a hash of what it was given for: a later change shows.
 * After a year it is looked at again (annex 3, 35). Pure. Decision IDs: ADR-0114, ADR-0103.
 */
import { UserError } from './appMessage';
import { GOALS, NEED_TEXT, type BusinessProcess } from './businessProcess';
import { fnv1a } from './contentHash';
import { monthsBefore } from './day';
import type { OscalArtifact, Party } from './oscalBase';
import { MANAGEMENT, signedBy } from './signed';
import { TALOS_NS, TALOS_PROP, getTalosProp, withTalosProp } from './talosProps';

export type ApprovedContent = 'risk-method' | 'protection-need';
const typeOf = (content: ApprovedContent) => `${content}-approval`;

export interface ContentApproval {
  by: string;
  /** `YYYY-MM-DD` */
  day: string;
  note: string;
  /** Where the signed decision is. */
  href: string;
  digest: string;
}

/** The last one. */
export function approvalOf({ metadata }: Pick<OscalArtifact, 'metadata'>, content: ApprovedContent): ContentApproval | undefined {
  const action = metadata.actions?.filter((a) => a.system === TALOS_NS && a.type === typeOf(content)).at(-1);
  if (!action) return undefined;
  const uuid = action.responsibleParties?.[0]?.partyUuids?.[0];
  return {
    by: metadata.parties?.find((p) => p.uuid === uuid)?.name ?? '',
    day: (action.date ?? '').slice(0, 10),
    note: action.remarks ?? '',
    href: action.links?.[0]?.href ?? '',
    digest: getTalosProp(action.props, TALOS_PROP.approvedContent) ?? '',
  };
}

/** `review`: a year has passed. */
export type ApprovalState = 'missing' | 'changed' | 'review' | 'valid';
export function approvalState(approval: ContentApproval | undefined, digest: string, today: string): ApprovalState {
  if (!approval) return 'missing';
  if (approval.digest !== digest) return 'changed';
  return monthsBefore(today, 12) >= approval.day ? 'review' : 'valid';
}

/** Adds the approval; those before stay. @throws UserError without a person. */
export function withApproval<T extends OscalArtifact>(document: T, content: ApprovedContent, { by, day, note, href, digest }: Omit<ContentApproval, 'by'> & { by: Party }): T {
  if (!by.name?.trim()) throw new UserError('risk-approval-incomplete', {}, 'The person is missing.');
  const next = { ...document };
  const [signed] = signedBy(next, by, MANAGEMENT);
  const action = {
    uuid: globalThis.crypto.randomUUID(),
    date: `${day}T00:00:00Z`,
    type: typeOf(content),
    system: TALOS_NS,
    props: withTalosProp(undefined, TALOS_PROP.approvedContent, digest),
    ...(href.trim() ? { links: [{ href: href.trim(), rel: 'evidence' }] } : {}),
    responsibleParties: [{ roleId: signed!.roleId, partyUuids: [signed!.partyUuid] }],
    ...(note.trim() ? { remarks: note.trim() } : {}),
  };
  next.metadata = { ...next.metadata, actions: [...(next.metadata.actions ?? []), action] };
  return next;
}

const byId = (processes: readonly BusinessProcess[]) => [...processes].sort((a, b) => (a.id < b.id ? -1 : 1));

/** Need and order of all processes; neither their names nor the reasons. */
export const needDigest = (processes: readonly BusinessProcess[]): string =>
  fnv1a(JSON.stringify(byId(processes).map((p) => [p.id, GOALS.map((g) => p.needs[g]?.need ?? ''), p.order ?? 0])));

/** What was approved, for the document: the processes themselves are in no OSCAL document. Not translated. */
export const needSummary = (processes: readonly BusinessProcess[]): string =>
  byId(processes)
    .map((p) => `- ${p.id} ${p.name}: ${GOALS.map((g) => `${g} ${p.needs[g] ? NEED_TEXT[p.needs[g].need] : '—'}`).join(', ')}${p.order ? `; order ${p.order}` : ''}`)
    .join('\n');
