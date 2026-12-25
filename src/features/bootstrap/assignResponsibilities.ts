/**
 * Writes the responsibilities of a bootstrap run and tells its own entries from the user's (ADR-0099 §4–§5). A `set-parameter` and a
 * responsible role carry what the run wrote; once somebody changes the value, or takes the role out, they are the user's and stay.
 * Decision IDs: ADR-0099, ADR-0053, ADR-0044.
 */
import { nameUuid } from '@/models/nameUuid';
import { omit } from '@/models/omit';
import { findPerson, personToParty, type Directory } from '@/models/people';
import type { Party } from '@/models/oscalBase';
import type { Profile, ProfileSetParameter } from '@/models/profile';
import { applyResponsible, changeResponsible, removeResponsible, withoutUnusedParties, type Responsible } from '@/models/responsible';
import { ASSET_OWNER, withRole } from '@/models/roles';
import type { SspImplementedRequirement, SystemSecurityPlan } from '@/models/ssp';
import { getTalosProp, TALOS_PROP, withoutTalosProp, withTalosProp } from '@/models/talosProps';
import { parseCommaList } from '@/data/commaList';
import type { ResponsibilityPlan } from './responsibilities';

export const NOTHING_ASSIGNED = { assigned: new Set<string>() as ReadonlySet<string>, kept: 0 };
/** In OSCAL's English like the ids; a text of the user where the bootstrap assistant wrote another one. */
const OWNER_TITLE = 'Asset owner';

const written = (values: readonly string[]) => values.join(' | ');
const isOwn = (sp: ProfileSetParameter) => {
  const value = getTalosProp(sp.props, TALOS_PROP.bootstrapValue);
  return value !== undefined && value === written(sp.values ?? []);
};

/** The values a run wrote into a profile and nobody changed since. */
export function bootstrapValues(profile: Profile): Map<string, { values: string[]; roleIds: string[] }> {
  return new Map(
    (profile.modify?.setParameters ?? [])
      .filter(isOwn)
      .map((sp) => [sp.paramId, { values: sp.values!, roleIds: parseCommaList(getTalosProp(sp.props, TALOS_PROP.bootstrapRoles) ?? '') }]),
  );
}

/** Sets the values (mutates `profile`). `assigned`: the controls that had one before; `kept`: somebody's own that differ from ours. */
export function assignInProfile(profile: Profile, plan: ResponsibilityPlan): { assigned: ReadonlySet<string>; kept: number } {
  const own = bootstrapValues(profile);
  const assigned = new Set(plan.asked.filter((a) => a.paramIds.some((id) => own.has(id))).map((a) => a.controlId));
  const asked = new Set(plan.asked.flatMap((a) => a.paramIds));
  const list = (profile.modify?.setParameters ?? []).filter((sp) => !(asked.has(sp.paramId) && isOwn(sp)));
  let kept = 0;
  for (const { paramIds, values, chosen } of plan.assignments) {
    for (const paramId of paramIds) {
      const theirs = list.find((sp) => sp.paramId === paramId);
      if (theirs?.values?.length) {
        if (written(theirs.values) !== written(values)) kept++;
        continue;
      }
      let props = withTalosProp(theirs?.props, TALOS_PROP.bootstrapValue, written(values));
      props = chosen.length > 0 ? withTalosProp(props, TALOS_PROP.bootstrapRoles, chosen.join(', ')) : withoutTalosProp(props, TALOS_PROP.bootstrapRoles);
      const entry: ProfileSetParameter = { ...theirs, paramId, props, values: [...values] };
      if (theirs) list[list.indexOf(theirs)] = entry;
      else list.push(entry);
    }
  }
  const modify = { ...omit(profile.modify ?? {}, 'setParameters'), ...(list.length > 0 ? { setParameters: list } : {}) };
  if (Object.keys(modify).length > 0) profile.modify = modify;
  else delete profile.modify;
  const used = new Set(plan.assignments.flatMap((a) => a.chosen));
  for (const role of plan.roles) if (used.has(role.id)) profile.metadata = withRole(profile.metadata, role);
  return { assigned, kept };
}

const mark = ({ roleId, partyUuids = [] }: Responsible) => [roleId, ...partyUuids].join(' ');
const marked = (role: Responsible): Responsible => ({ ...role, props: withTalosProp(role.props, TALOS_PROP.bootstrapValue, mark(role)) });
/** Written by a run and unchanged since. */
export const isBootstrapRole = (role: Responsible): boolean => getTalosProp(role.props, TALOS_PROP.bootstrapValue) === mark(role);

const ownerOf = (ssp: SystemSecurityPlan | undefined) =>
  ssp?.systemImplementation?.inventoryItems?.[0]?.responsibleParties?.find((r) => r.roleId === ASSET_OWNER);

/** The party for what an asset list says: a person TALOS knows, or a name, with the same uuid in every document. */
async function partyFor(owner: string, people: Directory): Promise<Party> {
  const known = findPerson(people, owner);
  if (known) return personToParty(known);
  const role = people.roles.find((r) => r.title === owner || r.id === owner);
  const uuid = await nameUuid(`talos-party:${owner.trim().toLowerCase()}`);
  return role ? { uuid, type: 'organization', name: role.title } : { uuid, type: 'person', name: owner.trim(), ...(owner.includes('@') ? { emailAddresses: [owner.trim()] } : {}) };
}

/** `ssp` with who answers for its asset in the inventory. Other roles there stay, and so does an owner somebody changed. */
export async function withOwner(ssp: SystemSecurityPlan, owner: string | undefined, people: Directory, before?: SystemSecurityPlan): Promise<SystemSecurityPlan> {
  const [item] = ssp.systemImplementation.inventoryItems ?? [];
  if (!item) return ssp;
  const stored = before?.systemImplementation?.inventoryItems?.[0]?.responsibleParties;
  const next = structuredClone(ssp);
  if (stored) next.systemImplementation.inventoryItems![0]!.responsibleParties = structuredClone(stored);
  const entry = ownerOf(next);
  if (entry && !isBootstrapRole(entry)) return next;
  if (!owner && !entry) return next;
  const party = owner && (await partyFor(owner, people));
  return applyResponsible(
    next,
    (d) => d.systemImplementation.inventoryItems![0]!.responsibleParties,
    (d, list) => {
      if (list) d.systemImplementation.inventoryItems![0]!.responsibleParties = list as { roleId: string; partyUuids: string[] }[];
      else delete d.systemImplementation.inventoryItems![0]!.responsibleParties;
    },
    (state) => {
      if (!party) return removeResponsible(state, ASSET_OWNER);
      const changed = changeResponsible(state, { id: ASSET_OWNER, title: people.roles.find((r) => r.id === ASSET_OWNER)?.title ?? OWNER_TITLE }, [party], 'parties');
      return { ...changed, list: changed.list.map((r) => (r.roleId === ASSET_OWNER ? marked(r) : r)) };
    },
  );
}

/**
 * The responsible roles of the requirements. Left alone: a role somebody set, and one somebody took out, which shows as a control the
 * profile had `assigned` and the stored SSP has without a role.
 */
export function assignInSsp(ssp: SystemSecurityPlan, plan: ResponsibilityPlan, before: SystemSecurityPlan | undefined, assigned: ReadonlySet<string>): SystemSecurityPlan {
  const next = structuredClone(ssp);
  const owner = ownerOf(next);
  const ownerParty = next.metadata.parties?.find((p) => p.uuid === owner?.partyUuids?.[0]);
  // One control can ask for several things: only one of them makes somebody responsible.
  const planned = new Map(plan.assignments.filter((a) => a.roleIds.length > 0).map((a) => [a.controlId, a]));
  const asked = new Set(plan.asked.map((a) => a.controlId));
  const cleared = new Set(plan.cleared);
  const hadBefore = new Set(before?.controlImplementation?.implementedRequirements.map((r) => r.controlId));
  const titles = new Map(plan.roles.map((r) => [r.id, r.title]));
  const formerParties: string[] = [];

  for (const requirement of next.controlImplementation.implementedRequirements) {
    const { controlId } = requirement;
    if (!asked.has(controlId)) continue;
    const roles = requirement.responsibleRoles ?? [];
    if (roles.some((r) => !isBootstrapRole(r))) continue;
    if (roles.length === 0 && hadBefore.has(controlId) && assigned.has(controlId)) continue;
    const own = plan.perAsset?.controlId === controlId ? plan.perAsset : undefined;
    const assignment = planned.get(controlId);
    // The user of the assistant neither saw it nor took it out.
    if (!assignment && !own && roles.length > 0 && !assigned.has(controlId) && !cleared.has(controlId)) continue;
    formerParties.push(...roles.flatMap((r) => r.partyUuids ?? []));
    if (roles.length > 0) delete requirement.responsibleRoles;
    if (own && roles.length > 0) setValue(requirement, own.paramId, undefined);
    const list: Responsible[] = own?.open && owner && ownerParty ? [{ roleId: ASSET_OWNER, partyUuids: [ownerParty.uuid] }] : (assignment?.roleIds ?? []).map((roleId) => ({ roleId }));
    if (list.length === 0) continue;
    for (const { roleId } of list) next.metadata = withRole(next.metadata, { id: roleId, title: titles.get(roleId) ?? roleId });
    requirement.responsibleRoles = list.map(marked);
    if (own?.open && !requirement.setParameters?.some((s) => s.paramId === own.paramId)) setValue(requirement, own.paramId, ownerParty ? [ownerParty.name ?? ''] : assignment!.values);
  }
  return withoutUnusedParties(next, formerParties);
}

function setValue(requirement: SspImplementedRequirement, paramId: string, values: string[] | undefined): void {
  const list = (requirement.setParameters ?? []).filter((s) => s.paramId !== paramId);
  if (values) list.push({ paramId, values });
  if (list.length > 0) requirement.setParameters = list;
  else delete requirement.setParameters;
}

