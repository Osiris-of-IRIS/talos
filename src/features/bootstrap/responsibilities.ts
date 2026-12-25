/**
 * What the user assigned in the bootstrap assistant, and what it means for the plans of a run (ADR-0099 §2–§5). Parameters in the
 * profile and responsible roles in the SSP come from one place, so they agree. Pure; `assignResponsibilities.ts` writes it.
 * Decision IDs: ADR-0099, ADR-0053, ADR-0026.
 */
import type { StoredArtifact } from '@/data/db';
import { getControlLabel } from '@/models/controlDisplay';
import type { Role } from '@/models/oscalBase';
import { DATA_OWNER_CONTROL, type PeopleParam, type ResponsibilityRow } from '@/models/peopleParams';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { roleTitleIn } from '@/models/roles';
import { getBootstrapSource, RESPONSIBILITIES_PREFIX } from './bootstrapProvenance';
import { bootstrapValues, isBootstrapRole } from './assignResponsibilities';
import type { GenerateResult } from './generateNist';
import type { BootstrapProfilePlan, BootstrapSspPlan } from './planBuilders';

/** By the first parameter id of a `PeopleParam`. An empty list was left open on purpose. */
export interface Choices {
  roles: Record<string, string[]>;
  levels: Record<string, string[]>;
}
export const NO_CHOICES: Choices = { roles: {}, levels: {} };

export interface Assignment {
  controlId: string;
  /** The control's readable name. */
  label: string;
  paramIds: string[];
  values: string[];
  /** The roles that were chosen, also for people a control only names. */
  chosen: string[];
  /** Who becomes responsible. */
  roleIds: string[];
}
export interface ResponsibilityPlan {
  assignments: Assignment[];
  /** Every parameter and control the assistant asked for: what it wrote there before and does not any more goes. */
  asked: { controlId: string; paramIds: string[] }[];
  roles: Pick<Role, 'id' | 'title'>[];
  /** Controls whose roles the user saw in the assistant and took out. */
  cleared: string[];
  /** The parameter an asset can answer for itself (§5). `open`: one of them does, so the profile leaves it to them. */
  perAsset?: { controlId: string; paramId: string; open: boolean };
}

const paramsOf = (row: ResponsibilityRow): PeopleParam[] =>
  [row.lead, row.officer, row.recipients, row.level, ...row.within, ...row.named].filter((p) => p !== undefined);
export const keyOf = (param: PeopleParam): string => param.paramIds[0]!;

/** The roles for a parameter. What is within a practice follows the practice until it gets its own. */
export function rolesOf(row: ResponsibilityRow, param: PeopleParam, { roles }: Choices): { ids: string[]; inherited: boolean } {
  const own = roles[keyOf(param)];
  if (own || param.kind !== 'within' || !row.lead) return { ids: own ?? [], inherited: false };
  return { ids: roles[keyOf(row.lead)] ?? [], inherited: true };
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

export function planResponsibilities(rows: readonly ResponsibilityRow[], choices: Choices, titleOf: (roleId: string) => string, shown: Choices = NO_CHOICES): ResponsibilityPlan {
  const all = rows.flatMap((row) => paramsOf(row).map((param) => ({ param, roleIds: param.kind === 'level' ? [] : rolesOf(row, param, choices).ids })));
  const responsible = (kind: PeopleParam['kind']) => ['lead', 'roles', 'officer', 'within'].includes(kind);
  // The officer first, then in the order of the practices.
  const order = [...all].sort((a, b) => Number(b.param.kind === 'officer') - Number(a.param.kind === 'officer'));
  const everybody = unique(order.filter((x) => responsible(x.param.kind)).flatMap((x) => x.roleIds));
  const dataOwner = all.find((x) => getControlLabel(x.param.control) === DATA_OWNER_CONTROL)?.param;
  return {
    assignments: all.flatMap(({ param, roleIds }) => {
      const named = param.kind === 'roles' ? everybody : roleIds;
      const values = param.kind === 'level' ? (choices.levels[keyOf(param)] ?? []) : named.map(titleOf);
      return values.length > 0 ? [{ controlId: param.control.id, label: getControlLabel(param.control), paramIds: param.paramIds, values, chosen: roleIds, roleIds: responsible(param.kind) ? roleIds : [] }] : [];
    }),
    cleared: rows.flatMap((row) => paramsOf(row).filter((p) => rolesOf(row, p, shown).ids.length > 0 && rolesOf(row, p, choices).ids.length === 0).map((p) => p.control.id)),
    asked: all.map(({ param }) => ({ controlId: param.control.id, paramIds: param.paramIds })),
    roles: unique(all.flatMap((x) => x.roleIds)).map((id) => ({ id, title: titleOf(id) })),
    ...(dataOwner ? { perAsset: { controlId: dataOwner.control.id, paramId: keyOf(dataOwner), open: false } } : {}),
  };
}

const within = (plan: ResponsibilityPlan, has: (controlId: string) => boolean): ResponsibilityPlan => ({
  ...plan,
  assignments: plan.assignments.filter((a) => has(a.controlId)),
  asked: plan.asked.filter((a) => has(a.controlId)),
});

/**
 * The plans of a run with who is responsible. A picked baseline is somebody's own: the values go into a profile on top of it (PO),
 * found again by its key; if it is such a profile already, into itself. `stored`: the profiles of the workspace.
 */
export function withResponsibilities(
  result: GenerateResult,
  plan: ResponsibilityPlan,
  overlayTitle: string,
  stored: readonly StoredArtifact<Profile>[] = [],
): GenerateResult {
  const overlays = new Map<string, BootstrapProfilePlan>();
  const baselineOf = (ssp: BootstrapSspPlan): BootstrapSspPlan['baseline'] => {
    const { baseline } = ssp;
    if (baseline?.kind !== 'profile') return baseline;
    const own = getBootstrapSource(stored.find((p) => p.uuid === baseline.profileUuid)?.artifact.metadata.props);
    const isOverlay = own?.startsWith(RESPONSIBILITIES_PREFIX) ?? false;
    const correlationKey = isOverlay ? own! : `${RESPONSIBILITIES_PREFIX}${baseline.profileUuid}`;
    // One that exists is used again: it has to lose what was cleared.
    const exists = stored.some((p) => getBootstrapSource(p.artifact.metadata.props) === correlationKey);
    if (plan.assignments.length === 0 && !exists) return baseline;
    overlays.set(correlationKey, {
      correlationKey,
      title: `${baseline.title} — ${overlayTitle}`,
      catalogUuid: baseline.profileUuid,
      catalogTitle: baseline.title,
      controlIds: [],
      includeAll: true,
      ...(isOverlay ? { onlyResponsibilities: true as const } : {}),
    });
    return { kind: 'generated', correlationKey };
  };
  const connected = result.plans.map((p): BootstrapSspPlan => {
    const baseline = baselineOf(p);
    return { ...p, ...(baseline ? { baseline } : {}) };
  });
  // Where one asset has somebody of its own, the profile cannot speak for all of them.
  const owned = new Set(connected.flatMap((p) => (p.owner && p.baseline?.kind === 'generated' ? [p.baseline.correlationKey] : [])));
  const planFor = (key: string | undefined): ResponsibilityPlan => (plan.perAsset && key && owned.has(key) ? { ...plan, perAsset: { ...plan.perAsset, open: true } } : plan);
  const forProfile = ({ correlationKey, controlIds, includeAll }: BootstrapProfilePlan): ResponsibilityPlan => {
    const ids = new Set(controlIds);
    const own = within(planFor(correlationKey), (id) => includeAll === true || ids.has(id));
    return own.perAsset?.open ? { ...own, assignments: own.assignments.filter((a) => a.controlId !== own.perAsset!.controlId) } : own;
  };
  const plans = connected.map((p): BootstrapSspPlan => ({ ...p, responsibilities: planFor(p.baseline?.kind === 'generated' ? p.baseline.correlationKey : undefined) }));
  // BSI: a practice about "Standorte" is in no profile when no asset is one. Do not drop what was assigned without a word.
  const covered = new Set(result.profiles.flatMap((p) => p.controlIds));
  const everything = overlays.size > 0 || result.profiles.some((p) => p.includeAll);
  const nowhere = everything ? [] : plan.assignments.filter((a) => a.chosen.length > 0 && !covered.has(a.controlId)).map((a) => a.label);
  const warnings = nowhere.length > 0 ? [...result.warnings, { code: 'bootstrap-responsibility-nowhere' as const, params: { controls: nowhere.join(', ') } }] : result.warnings;
  return { ...result, warnings, plans, profiles: [...result.profiles, ...overlays.values()].map((p) => ({ ...p, responsibilities: forProfile(p) })) };
}

/** What earlier runs assigned, to start from; and the titles of the roles they used. The profiles say it; where an SSP follows another
 * profile now, its responsible roles do. */
export function choicesFromProfiles(
  rows: readonly ResponsibilityRow[],
  profiles: readonly StoredArtifact<Profile>[],
  titleOf: (roleId: string) => string,
  ssps: readonly StoredArtifact<SystemSecurityPlan>[] = [],
): { choices: Choices; titles: Record<string, string> } {
  const choices: Choices = { roles: {}, levels: {} };
  const titles: Record<string, string> = {};
  const generated = profiles.map((p) => p.artifact).filter((p) => getBootstrapSource(p.metadata.props));
  const written = generated.map((profile) => ({ profile, values: bootstrapValues(profile) }));
  const valueOf = (param: PeopleParam) => written.map(({ profile, values }) => ({ profile, value: values.get(keyOf(param)) })).find((x) => x.value);
  const rolesFor = (param: PeopleParam): string[] | undefined => {
    const found = valueOf(param);
    for (const id of found?.value?.roleIds ?? []) titles[id] = roleTitleIn(found!.profile.metadata, id) ?? titleOf(id);
    return found?.value?.roleIds ?? fromSsps(param);
  };
  const inSsps = new Map<string, { roleIds: string[]; ssp: SystemSecurityPlan }>();
  for (const { artifact: ssp } of ssps) {
    for (const { controlId, responsibleRoles = [] } of ssp.controlImplementation?.implementedRequirements ?? []) {
      if (responsibleRoles.length > 0 && !inSsps.has(controlId) && responsibleRoles.every((r) => isBootstrapRole(r) && !r.partyUuids)) inSsps.set(controlId, { roleIds: responsibleRoles.map((r) => r.roleId), ssp });
    }
  }
  const fromSsps = (param: PeopleParam): string[] | undefined => {
    const found = param.kind === 'recipients' ? undefined : inSsps.get(param.control.id);
    for (const id of found?.roleIds ?? []) titles[id] ??= roleTitleIn(found!.ssp.metadata, id) ?? titleOf(id);
    return found?.roleIds;
  };
  /** Asked for and left open: the control is in a profile with assignments, but has no value there. */
  const leftOpen = (param: PeopleParam) =>
    getControlLabel(param.control) !== DATA_OWNER_CONTROL &&
    written.some(({ profile, values }) => values.size > 0 && profile.imports.some((i) => i.includeAll || i.includeControls?.some((s) => s.withIds?.includes(param.control.id))) && !profile.modify?.setParameters?.some((s) => s.paramId === keyOf(param)));
  for (const row of rows) {
    if (row.level) {
      const level = valueOf(row.level)?.value;
      if (level) choices.levels[keyOf(row.level)] = level.values;
    }
    for (const param of [row.lead, row.officer, row.recipients, ...row.named].filter((p) => p !== undefined)) {
      const roles = rolesFor(param);
      if (roles?.length) choices.roles[keyOf(param)] = roles;
    }
    const lead = row.lead ? (choices.roles[keyOf(row.lead)] ?? []) : [];
    for (const param of row.within) {
      const roles = rolesFor(param) ?? (lead.length > 0 && leftOpen(param) ? [] : undefined);
      if (roles && roles.join() !== lead.join()) choices.roles[keyOf(param)] = roles;
    }
  }
  return { choices, titles };
}
