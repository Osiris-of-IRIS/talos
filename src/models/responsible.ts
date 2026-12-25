/**
 * Who is responsible, in OSCAL's two forms (ADR-0099 §1): `responsible-roles`, where a role can stand alone, and
 * `responsible-parties`, which require a party. Where nobody is named, the party is the unit that has the role. A change of the list
 * changes the metadata it points into, so no reference is left open. Pure. Decision IDs: ADR-0099, ADR-0040.
 */
import type { Link, MarkupMultiline, Metadata, OscalArtifact, Party, Prop, Role } from './oscalBase';
import { roleTitleIn, withRole } from './roles';

export interface Responsible {
  roleId: string;
  partyUuids?: string[];
  props?: Prop[];
  links?: Link[];
  remarks?: MarkupMultiline;
}
/** `parties`: OSCAL requires at least one there. */
export type ResponsibleForm = 'roles' | 'parties';

/** A list and the metadata of its document. */
export interface ResponsibleState {
  metadata: Metadata;
  list: readonly Responsible[] | undefined;
}
interface Changed extends ResponsibleState {
  list: Responsible[];
}

/** The unit that has a role, where OSCAL wants a party and nobody was named. */
const isUnitOf = (party: Party, roleTitle: string | undefined) => party.type === 'organization' && party.name === roleTitle;

const partiesOf = ({ metadata }: Pick<ResponsibleState, 'metadata'>, uuids: readonly string[] | undefined): Party[] =>
  (uuids ?? []).flatMap((uuid) => metadata.parties?.find((p) => p.uuid === uuid) ?? []);

/** Who was named for a role; not the unit TALOS wrote. */
export function peopleOf(state: ResponsibleState, entry: Responsible): Party[] {
  return partiesOf(state, entry.partyUuids).filter((p) => !isUnitOf(p, roleTitleIn(state.metadata, entry.roleId)));
}
export const namesOf = (state: ResponsibleState, roleId: string): string[] =>
  (state.list ?? []).filter((r) => r.roleId === roleId).flatMap((r) => peopleOf(state, r).map((p) => p.name ?? p.shortName ?? p.uuid));

/** The role is responsible, and these people for it (nobody: the role alone). An entry it has keeps its place and its remarks. */
export function changeResponsible(state: ResponsibleState, role: Pick<Role, 'id' | 'title'>, people: readonly Party[], form: ResponsibleForm): Changed {
  let metadata = withRole(state.metadata, role);
  const title = roleTitleIn(metadata, role.id)!;
  let parties = [...people];
  if (parties.length === 0 && form === 'parties') {
    parties = [metadata.parties?.find((p) => isUnitOf(p, title)) ?? { uuid: globalThis.crypto.randomUUID(), type: 'organization', name: title }];
  }
  const missing = parties.filter((p) => !metadata.parties?.some((x) => x.uuid === p.uuid));
  const previous = state.list?.find((r) => r.roleId === role.id);
  const entry: Responsible = { ...previous, roleId: role.id, partyUuids: parties.map((p) => p.uuid) };
  if (parties.length === 0) delete entry.partyUuids;
  if (missing.length > 0) metadata = { ...metadata, parties: [...(metadata.parties ?? []), ...missing] };
  const list = previous ? state.list!.map((r) => (r === previous ? entry : r)) : [...(state.list ?? []), entry];
  const next = { metadata, list };
  const unit = partiesOf(state, previous?.partyUuids).filter((p) => isUnitOf(p, title) && !entry.partyUuids?.includes(p.uuid));
  return unit.length === 0 ? next : { ...next, metadata: withoutParties(metadata, unit.map((p) => p.uuid)) };
}

export function removeResponsible(state: ResponsibleState, roleId: string): Changed {
  return { metadata: state.metadata, list: (state.list ?? []).filter((r) => r.roleId !== roleId) };
}

function withoutParties(metadata: Metadata, uuids: readonly string[]): Metadata {
  const { parties = [], ...rest } = metadata;
  const kept = parties.filter((p) => !uuids.includes(p.uuid));
  return kept.length > 0 ? { ...rest, parties: kept } : rest;
}

/** `artifact` without those of `uuids` that nothing in it names any more: a document holds only the people it needs (ADR-0100 §1). */
export function withoutUnusedParties<T extends OscalArtifact>(artifact: T, uuids: readonly string[]): T {
  if (uuids.length === 0 || !artifact.metadata.parties) return artifact;
  const { parties, ...metadata } = artifact.metadata;
  const used = JSON.stringify({ ...artifact, metadata }) + JSON.stringify(parties.map((p) => p.memberOfOrganizations ?? []));
  return { ...artifact, metadata: withoutParties(artifact.metadata, uuids.filter((uuid) => !used.includes(uuid))) };
}

/** A copy of the document with a list changed. People who lost their last task there leave it; an empty list is not written. */
export function applyResponsible<T extends OscalArtifact>(
  document: T,
  read: (d: T) => readonly Responsible[] | undefined,
  write: (d: T, list: Responsible[] | undefined) => void,
  change: (state: ResponsibleState) => ResponsibleState,
): T {
  const next = structuredClone(document);
  const before = read(next) ?? [];
  const { metadata, list = [] } = change({ metadata: next.metadata, list: before });
  next.metadata = metadata;
  write(next, list.length > 0 ? [...list] : undefined);
  const still = new Set(list.flatMap((r) => r.partyUuids ?? []));
  return withoutUnusedParties(next, before.flatMap((r) => r.partyUuids ?? []).filter((uuid) => !still.has(uuid)));
}

/** Every list of the document changed: `responsible-roles` and `responsible-parties`, wherever they are. */
function mapLists(value: unknown, change: (list: Responsible[], needsParty: boolean) => Responsible[]): unknown {
  if (Array.isArray(value)) return value.map((v) => mapLists(v, change));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]): [string, unknown][] => {
      if ((key !== 'responsibleRoles' && key !== 'responsibleParties') || !Array.isArray(v)) return [[key, mapLists(v, change)]];
      const list = change(v as Responsible[], key === 'responsibleParties');
      return list.length > 0 ? [[key, list]] : [];
    }),
  );
}

/** The document without a party, wherever it was named. A role that can stand alone stays. */
export function withoutParty<T extends OscalArtifact>(document: T, uuid: string): T {
  const next = mapLists(document, (list, needsParty) =>
    list.flatMap((entry) => {
      if (!entry.partyUuids?.includes(uuid)) return [entry];
      const partyUuids = entry.partyUuids.filter((u) => u !== uuid);
      if (partyUuids.length > 0) return [{ ...entry, partyUuids }];
      if (needsParty) return [];
      const alone = { ...entry };
      delete alone.partyUuids;
      return [alone];
    }),
  ) as T;
  return { ...next, metadata: withoutParties(next.metadata, [uuid]) };
}

export function withoutRole<T extends OscalArtifact>(document: T, roleId: string): T {
  const next = mapLists(document, (list) => list.filter((r) => r.roleId !== roleId)) as T;
  return { ...next, metadata: { ...next.metadata, roles: (next.metadata.roles ?? []).filter((r) => r.id !== roleId) } };
}
