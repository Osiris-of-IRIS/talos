/**
 * Profile tailoring helpers behind the profile Groups and Modify tabs (ADR-0047 §6, amends
 * ADR-0032 §1/§5/§6). Pure and immutable: each helper returns a new profile and never mutates its
 * input. They never write an empty array or an empty `modify`, so every result stays valid against
 * the NIST 1.2.3 profile schema (ADR-0040). Decision IDs: ADR-0047, ADR-0032, ADR-0040, ADR-0088, ADR-0089.
 *
 * Group paths are index paths into `merge.custom.groups` (`[0, 2]` = third sub-group of the first
 * group). Cost: every helper clones the profile once — O(size of the profile) per edit, the same as
 * the editors' existing `structuredClone` pattern.
 */
import type { Control } from './control';
import type {
  Alter,
  AlterAdd,
  AlterPosition,
  AlterRemove,
  Merge,
  MergeStructure,
  Modify,
  Profile,
  ProfileGroup,
} from './profile';
import { BSI_PROPERTY_NS, isBsiNamespace } from './bsiFindings';

const clone = <T>(v: T): T => structuredClone(v);

// ---------------------------------------------------------------- merge

export function getMergeStructure(profile: Profile): MergeStructure {
  if (profile.merge?.custom) return 'custom';
  if (profile.merge?.flat) return 'flat';
  return 'as-is';
}

function withStructure(merge: Merge | undefined, structure: MergeStructure): Merge {
  const next: Merge = {};
  if (merge?.combine) next.combine = clone(merge.combine);
  if (structure === 'as-is') next.asIs = true;
  else if (structure === 'flat') next.flat = {};
  else next.custom = merge?.custom ? clone(merge.custom) : {};
  return next;
}

/** Sets exactly one of as-is / flat / custom (OSCAL choice); the combine method is kept. Leaving
 * `custom` drops its groups — callers confirm first (ADR-0047 §6). An imported `combine` is kept
 * as it is; TALOS never sets one (in 1.2.3 `combine` must be an empty object). */
export function setMergeStructure(profile: Profile, structure: MergeStructure): Profile {
  return { ...clone(profile), merge: withStructure(profile.merge, structure) };
}

/** A profile that describes itself with BSI's properties also says how it is structured (`chapters-structure`, ADR-0088). Any
 * other profile, and one that says it already, is returned as it is. */
export function describeStructure(profile: Profile): Profile {
  const props = profile.metadata.props ?? [];
  if (!profile.merge || !props.some((p) => isBsiNamespace(p.ns))) return profile;
  const value = getMergeStructure(profile).toUpperCase();
  const isStructure = (p: { name: string; ns?: string }) => p.name === 'chapters-structure' && isBsiNamespace(p.ns);
  if (props.find(isStructure)?.value === value) return profile;
  const next = clone(profile);
  next.metadata.props = [...props.filter((p) => !isStructure(p)), { name: 'chapters-structure', value, ns: BSI_PROPERTY_NS }];
  return next;
}

// ---------------------------------------------------------------- custom groups

/** Identity of a new group in BSI's target form (ADR-0062 §4): id `_<uuid>`, the same uuid as
 * `alt-identifier`. OSCAL allows neither that nor a `label` on profile groups, so both are BSI props. */
export function newGroupIdentity(): Pick<ProfileGroup, 'id' | 'props'> {
  const uuid = globalThis.crypto.randomUUID();
  return { id: `_${uuid}`, props: [{ name: 'alt-identifier', ns: BSI_PROPERTY_NS, value: uuid }] };
}

function groupList(profile: Profile, parentPath: number[] | null): ProfileGroup[] | undefined {
  if (!parentPath || parentPath.length === 0) return profile.merge?.custom?.groups;
  return getGroupAt(profile, parentPath)?.groups;
}

export function getGroupAt(profile: Profile, path: number[]): ProfileGroup | undefined {
  let list = profile.merge?.custom?.groups;
  let group: ProfileGroup | undefined;
  for (const idx of path) {
    group = list?.[idx];
    if (!group) return undefined;
    list = group.groups;
  }
  return group;
}

/** Adds a group at the top level (`parentPath` null) or as a sub-group; switches the profile to the
 * custom structure if it was not custom yet. */
export function addGroup(
  profile: Profile,
  parentPath: number[] | null,
  init: Pick<ProfileGroup, 'id' | 'title' | 'props'>,
): Profile {
  const next =
    getMergeStructure(profile) === 'custom' ? clone(profile) : setMergeStructure(profile, 'custom');
  const group: ProfileGroup = { title: init.title };
  if (init.id?.trim()) group.id = init.id.trim();
  if (init.props?.length) group.props = init.props;
  if (!parentPath || parentPath.length === 0) {
    const custom = next.merge!.custom!;
    (custom.groups ??= []).push(group);
  } else {
    const parent = getGroupAt(next, parentPath);
    if (!parent) return profile;
    (parent.groups ??= []).push(group);
  }
  return next;
}

export function updateGroup(
  profile: Profile,
  path: number[],
  patch: { label?: string; title?: string },
): Profile {
  const next = clone(profile);
  const group = getGroupAt(next, path);
  if (!group) return profile;
  if (patch.title !== undefined) group.title = patch.title;
  if (patch.label !== undefined) {
    const props = (group.props ?? []).filter((p) => p.name !== 'label');
    if (patch.label.trim()) props.push({ name: 'label', ns: BSI_PROPERTY_NS, value: patch.label });
    if (props.length > 0) group.props = props;
    else delete group.props;
  }
  return next;
}

export function removeGroup(profile: Profile, path: number[]): Profile {
  if (path.length === 0) return profile;
  const next = clone(profile);
  const parentPath = path.slice(0, -1);
  const list = groupList(next, parentPath.length ? parentPath : null);
  const idx = path[path.length - 1]!;
  if (!list || idx >= list.length) return profile;
  list.splice(idx, 1);
  if (list.length === 0) {
    if (parentPath.length) delete getGroupAt(next, parentPath)!.groups;
    else delete next.merge!.custom!.groups;
  }
  return next;
}

/** Puts exactly `ids` into the group (one insert-controls / include-controls entry); `[]` clears. */
export function setGroupControls(profile: Profile, path: number[], ids: string[]): Profile {
  const next = clone(profile);
  const group = getGroupAt(next, path);
  if (!group) return profile;
  if (ids.length) group.insertControls = [{ includeControls: [{ withIds: [...ids] }] }];
  else delete group.insertControls;
  return next;
}

/** Every control id a group holds by id, deduped, in order (imported data may spread them). */
export function getGroupControlIds(group: ProfileGroup): string[] {
  const ids: string[] = [];
  for (const ins of group.insertControls ?? []) {
    for (const sel of ins.includeControls ?? []) {
      for (const id of sel.withIds ?? []) if (!ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

// ---------------------------------------------------------------- modify

export function normalizeModify(profile: Profile): Profile {
  const m = profile.modify;
  if (!m) return profile;
  if (m.setParameters && m.setParameters.length === 0) delete m.setParameters;
  if (m.alters) {
    m.alters = m.alters.filter((a) => (a.removes?.length ?? 0) > 0 || (a.adds?.length ?? 0) > 0);
    if (m.alters.length === 0) delete m.alters;
  }
  if (Object.keys(m).length === 0) delete profile.modify;
  return profile;
}

function modifyOf(profile: Profile): Modify {
  return (profile.modify ??= {});
}

export function getSetParameterValues(profile: Profile, paramId: string): string[] {
  return profile.modify?.setParameters?.find((sp) => sp.paramId === paramId)?.values ?? [];
}

/** Sets a param's values (first entry with that `param-id`, created if missing). `[]` clears the
 * values but keeps the entry and its other fields; use `removeSetParameter` to drop it. */
export function setParameterValues(profile: Profile, paramId: string, values: string[]): Profile {
  const next = clone(profile);
  const list = (modifyOf(next).setParameters ??= []);
  let sp = list.find((s) => s.paramId === paramId);
  if (!sp) {
    if (values.length === 0) return normalizeModify(next);
    sp = { paramId };
    list.push(sp);
  }
  if (values.length) sp.values = [...values];
  else delete sp.values;
  return normalizeModify(next);
}

export function removeSetParameter(profile: Profile, paramId: string): Profile {
  const next = clone(profile);
  if (next.modify?.setParameters)
    next.modify.setParameters = next.modify.setParameters.filter((sp) => sp.paramId !== paramId);
  return normalizeModify(next);
}

export function getAlter(profile: Profile, controlId: string): Alter | undefined {
  return profile.modify?.alters?.find((a) => a.controlId === controlId);
}

function alterOf(profile: Profile, controlId: string): Alter {
  const alters = (modifyOf(profile).alters ??= []);
  let alter = alters.find((a) => a.controlId === controlId);
  if (!alter) {
    alter = { controlId };
    alters.push(alter);
  }
  return alter;
}

/** OSCAL's criteria of a `remove`, in the order they are shown. */
export const REMOVE_CRITERIA = [
  ['by-item-name', 'byItemName'],
  ['by-id', 'byId'],
  ['by-name', 'byName'],
  ['by-class', 'byClass'],
  ['by-ns', 'byNs'],
] as const;

/** All criteria of a remove, as OSCAL writes them. */
export function describeRemove(r: AlterRemove): string {
  return REMOVE_CRITERIA.flatMap(([name, key]) => (r[key] ? [`${name}: ${r[key]}`] : [])).join(', ') || '—';
}

/** Adds one remove; several criteria must all apply (ADR-0089), blank ones are ignored. */
export function addAlterRemove(profile: Profile, controlId: string, remove: AlterRemove): Profile {
  const cleaned: AlterRemove = {};
  for (const [k, v] of Object.entries(remove) as [keyof AlterRemove, string | undefined][]) {
    if (v?.trim()) cleaned[k] = v.trim();
  }
  if (Object.keys(cleaned).length === 0) return profile;
  const next = clone(profile);
  (alterOf(next, controlId).removes ??= []).push(cleaned);
  return normalizeModify(next);
}

export function removeAlterRemove(profile: Profile, controlId: string, index: number): Profile {
  const next = clone(profile);
  const alter = getAlter(next, controlId);
  alter?.removes?.splice(index, 1);
  if (alter?.removes?.length === 0) delete alter.removes;
  return normalizeModify(next);
}

/** Something to add to a control (ADR-0089). `byId` names the part it goes into (`starting`, `ending`) or the part or parameter it
 * goes next to (`before`, `after`). */
export type AlterItemInput = { byId?: string } & (
  | { kind: 'part'; position: AlterPosition; name: string; title?: string; prose?: string }
  | { kind: 'param'; position: AlterPosition; id: string; label?: string }
  | { kind: 'prop'; position: 'starting' | 'ending'; name: string; value: string; ns?: string }
  | { kind: 'link'; position: 'starting' | 'ending'; href: string; rel?: string; text?: string }
  /** Replaces the title of the control or part. */
  | { kind: 'title'; title: string }
);

/** OSCAL `token`: how names and ids are written. */
const TOKEN = /^[\p{L}_][\p{L}\p{N}.\-_]*$/u;
const URI = /^[a-zA-Z][a-zA-Z0-9+.-]+:\S+$/;

/** `value` without surrounding blanks and without empty entries. */
function filled<T extends Record<string, string | undefined>>(value: T): T {
  return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (v?.trim() ? [[k, v.trim()]] : []))) as T;
}

/** The OSCAL `add` for an input; undefined while something required is missing or malformed. */
export function alterAddOf(input: AlterItemInput): AlterAdd | undefined {
  const byId = input.byId?.trim();
  if (byId && !TOKEN.test(byId)) return undefined;
  const at = byId ? { byId } : {};
  if (input.kind === 'title') return input.title.trim() ? { ...at, title: input.title.trim() } : undefined;
  if (!byId && (input.position === 'before' || input.position === 'after')) return undefined;
  const place = { position: input.position, ...at };
  switch (input.kind) {
    case 'part':
      return TOKEN.test(input.name.trim()) ? { ...place, parts: [filled({ name: input.name, title: input.title, prose: input.prose })] } : undefined;
    case 'param':
      return TOKEN.test(input.id.trim()) ? { ...place, params: [filled({ id: input.id, label: input.label })] } : undefined;
    case 'prop': {
      const prop = filled({ name: input.name, value: input.value, ns: input.ns });
      return TOKEN.test(prop.name ?? '') && prop.value && (!prop.ns || URI.test(prop.ns)) ? { ...place, props: [prop] } : undefined;
    }
    case 'link': {
      const link = filled({ href: input.href, rel: input.rel, text: input.text });
      return link.href && !/\s/.test(link.href) && (!link.rel || TOKEN.test(link.rel)) ? { ...place, links: [link] } : undefined;
    }
  }
}

/** Adds one item; an input that is not complete changes nothing. */
export function addAlterItem(profile: Profile, controlId: string, input: AlterItemInput): Profile {
  const add = alterAddOf(input);
  if (!add) return profile;
  const next = clone(profile);
  (alterOf(next, controlId).adds ??= []).push(add);
  return normalizeModify(next);
}

export function removeAlterAdd(profile: Profile, controlId: string, index: number): Profile {
  const next = clone(profile);
  const alter = getAlter(next, controlId);
  alter?.adds?.splice(index, 1);
  if (alter?.adds?.length === 0) delete alter.adds;
  return normalizeModify(next);
}

/** Removes every alter of one control (used for alters outside the resolved set). */
export function removeAlter(profile: Profile, controlId: string): Profile {
  const next = clone(profile);
  if (next.modify?.alters)
    next.modify.alters = next.modify.alters.filter((a) => a.controlId !== controlId);
  return normalizeModify(next);
}

// ---------------------------------------------------------------- resolved set

/** Set-parameters whose param and alters whose control are not in the resolved control set
 * (`controlsById` as from `resolveProfileEffectiveControls`, dual-keyed by ADR-0021) — listed and
 * kept by the Modify tab, never dropped. */
export function unresolvedTailoring(
  profile: Profile,
  controlsById: Map<string, Control>,
): { setParameterIds: string[]; alterControlIds: string[] } {
  const paramIds = new Set<string>();
  for (const c of controlsById.values()) for (const p of c.params ?? []) paramIds.add(p.id);
  return {
    setParameterIds: (profile.modify?.setParameters ?? [])
      .map((sp) => sp.paramId)
      .filter((id) => !paramIds.has(id)),
    alterControlIds: (profile.modify?.alters ?? [])
      .map((a) => a.controlId)
      .filter((id) => !controlsById.has(id)),
  };
}
