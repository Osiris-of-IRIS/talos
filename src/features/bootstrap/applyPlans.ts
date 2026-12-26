/**
 * Apply generated bootstrap results to the workspace (ADR-0026, ADR-0053).
 *
 * 1. Baseline profiles (BSI-style, §1) are created once and afterwards found by their
 *    `bootstrap-source` correlation key: a re-run replaces only the selection of their first import
 *    (`include-controls`) and its catalog reference; title, exclusions, modify, merge and any further
 *    imports the user added are kept (PO Q2, 2026-12-13).
 * 2. SSPs are found by their correlation key too. A new one is created from a blank SSP with the
 *    user's default creator (ADR-0033) and — when the setting is on — the `this-system` component
 *    (ADR-0041). An existing one is changed according to `mode` (PO Q7, 2026-11-16; Q3/Q4, 2026-12-13):
 *    - `update` (default): control-implementation merged by control-id (`mergeControlImplementation`),
 *      system-characteristics merged (`mergeSystemCharacteristics`: what was typed stays), inventory-items regenerated,
 *      everything else kept;
 *    - `recreate`: content reset to a freshly generated SSP in place — uuid, document-ids, system ids
 *      and metadata (creator, parties, version) are kept so references to the SSP still resolve; so are decisions about categories (ADR-0108).
 *    Both are saved as a new version (ADR-0072).
 * 3. Every SSP with a baseline gets `import-profile` → a back-matter resource naming the profile
 *    (ADR-0032 §7 convention), so it resolves in TALOS and passes the import-profile rule (ADR-0040).
 * 4. SSP groups the plans name are created once; SSPs join them (ADR-0087).
 * 5. Responsibilities: values in the profiles, roles in the SSPs, and who answers for the asset (ADR-0099).
 * 6. The protection need per goal and the impact of information types, as stored with the assets and processes (ADR-0110 §7).
 */
import { withGeneratedAssessmentAlters } from '@/models/assessmentObjectives';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadProfileWorkspace, saveProfile, type ProfileWorkspace } from '@/data/saveProfile';
import { resolveSspImportProfile } from '@/data/talosRules';
import type { StoredArtifact } from '@/data/db';
import { loadUserSettings } from '@/data/userSettingsStore';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import type { UserSettings } from '@/models/userSettings';
import { ensureArtifactResource } from '@/models/backMatter';
import { applyInclusion, type Profile } from '@/models/profile';
import { describeStructure } from '@/models/profileTailoring';
import { categoryDecisions, withCategoryDecision } from '@/models/categoryDecisions';
import { getScope, withScope } from '@/models/scopeProps';
import { withThisSystemComponent } from '@/features/ssps/thisSystem';
import {
  uuidSystemId,
  type SystemCharacteristics,
  type SystemId,
  type SystemSecurityPlan,
} from '@/models/ssp';
import { createBlankSsp } from '@/features/ssps/blank';
import { createBlankProfile } from '@/features/profiles/blank';
import { getNeedFacts } from '@/data/needFacts';
import { loadPeople } from '@/data/peopleStore';
import { withNeedInSsp, type NeedFacts } from '@/models/needInSsp';
import type { Directory } from '@/models/people';
import { logger } from '@/shared/logger';
import {
  findProfileByCorrelationKey,
  findSspByCorrelationKey,
  withBootstrapSource,
} from './bootstrapProvenance';
import { assignInProfile, assignInSsp, NOTHING_ASSIGNED, withOwner } from './assignResponsibilities';
import { withInformationTypeUuids } from './informationTypes';
import { createPlannedGroups, joinPlannedGroups } from './groupPlans';
import { mergeControlImplementation } from './mergeControlImplementation';
import { hasGeneratedName, mergeSystemCharacteristics } from './mergeSystemCharacteristics';
import { withKnownInventoryUuids, type BaselineRef, type BootstrapProfilePlan, type BootstrapSspPlan } from './planBuilders';

export const BOOTSTRAP_APPLY_DECISION_IDS = ['ADR-0053', 'ADR-0026', 'ADR-0087', 'ADR-0088', 'ADR-0099', 'ADR-0108', 'ADR-0110'];

/** What to do with SSPs a previous run generated (PO decision Q7, 2026-11-16). */
export type ApplyMode = 'update' | 'recreate';

export interface ApplyOptions {
  /** Baseline profiles to create or update first (BSI-style). */
  profiles?: BootstrapProfilePlan[];
  mode?: ApplyMode;
}

export interface ApplyResult {
  created: number;
  updated: number;
  profilesCreated: number;
  profilesUpdated: number;
  /** Requirements kept although their control left the baseline (hand-entered content), all SSPs. */
  keptControls: number;
  groupsCreated: number;
  /** Values of parameters somebody changed, which a run left as they are although it had others (ADR-0099 §4). */
  keptResponsibilities: number;
}

interface ProfileRef {
  uuid: string;
  title: string;
}
/** `assigned`: controls the run before had assigned in this profile. */
type ProfileOutcome = { outcome: 'created' | 'updated'; ref: ProfileRef; assigned: ReadonlySet<string>; kept: number };

/** Plans carry no system id (they are pure and do not know the SSP's uuid). Keep the SSP's existing
 * ids on a re-run — a system id must stay stable — or seed the SSP's uuid, so `system-ids` is never
 * empty (valid by construction, ADR-0040). */
function withSystemIds(
  sc: SystemCharacteristics,
  existing: SystemId[] | undefined,
  sspUuid: string,
): SystemCharacteristics {
  if (sc.systemIds.length > 0) return sc;
  return { ...sc, systemIds: existing && existing.length > 0 ? existing : [uuidSystemId(sspUuid)] };
}

/** Why categories do not apply was decided by a person, not generated: it stays when the rest is made anew (ADR-0108 §4). */
const withDecisionsOf = (before: SystemSecurityPlan, sc: SystemCharacteristics): SystemCharacteristics => ({
  ...sc,
  props: categoryDecisions(before.systemCharacteristics?.props).reduce(withCategoryDecision, sc.props ?? []),
});

/** Point the SSP's import-profile at `profile` through a back-matter resource (mutates `ssp`). */
function setImportProfile(ssp: SystemSecurityPlan, profile: ProfileRef): void {
  const resourceUuid = ensureArtifactResource(ssp, profile.uuid, profile.title);
  ssp.importProfile = { ...ssp.importProfile, href: `#${resourceUuid}` };
}

async function applyProfilePlan(
  repo: ArtifactRepository<Profile>,
  workspace: ProfileWorkspace,
  plan: BootstrapProfilePlan,
  settings: UserSettings,
): Promise<ProfileOutcome> {
  const match = findProfileByCorrelationKey(workspace.profiles, plan.correlationKey);
  let profile = match
    ? structuredClone(match.artifact)
    : applyDocumentDefaults(createBlankProfile(), settings);
  if (!match) {
    profile.metadata.title = plan.title;
    profile.metadata.props = withBootstrapSource(profile.metadata.props, plan.correlationKey);
  }
  if (!plan.onlyResponsibilities) {
    const resourceUuid = ensureArtifactResource(profile, plan.catalogUuid, plan.catalogTitle);
    const first = profile.imports[0] ?? { href: '' };
    first.href = `#${resourceUuid}`;
    // A control withdrawn since the last run stays selected; it is only not newly selected (ADR-0055).
    const withdrawn = new Set(plan.withdrawnControlIds);
    const stillSelected = (first.includeControls?.[0]?.withIds ?? []).filter((id) => withdrawn.has(id));
    applyInclusion(first, plan.includeAll ? { mode: 'all' } : { mode: 'byId', ids: [...plan.controlIds, ...stillSelected] });
    profile.imports = [first, ...profile.imports.slice(1)];
  }
  if (plan.assessmentControls) {
    // Generated assessment objectives (ADR-0057 §4): only the marked parts change; the user's alters stay.
    const modify = withGeneratedAssessmentAlters(profile.modify, plan.assessmentControls);
    if (modify.alters || modify.setParameters) profile.modify = modify;
    else delete profile.modify;
  }

  // Like the title, the scope is the user's once it is there (ADR-0088).
  if (plan.targetObjects && !getScope(profile.metadata.props, 'targetObjects')) {
    profile.metadata.props = withScope(profile.metadata.props, 'targetObjects', plan.targetObjects);
  }
  profile = describeStructure(profile);
  const { assigned, kept } = plan.responsibilities ? assignInProfile(profile, plan.responsibilities) : NOTHING_ASSIGNED;

  if (match) {
    await saveProfile(match.uuid, profile, workspace);
    return { outcome: 'updated', ref: { uuid: match.uuid, title: profile.metadata.title }, assigned, kept };
  }
  await repo.create({ uuid: profile.uuid, type: 'profile', origin: 'user', artifact: profile });
  return { outcome: 'created', ref: { uuid: profile.uuid, title: profile.metadata.title }, assigned, kept };
}

function baselineProfile(
  baseline: BaselineRef | undefined,
  generated: Map<string, ProfileRef>,
): ProfileRef | undefined {
  if (!baseline) return undefined;
  if (baseline.kind === 'profile') return { uuid: baseline.profileUuid, title: baseline.title };
  return generated.get(baseline.correlationKey);
}

/** A blank SSP as the user's settings seed it (default creator, `this-system` component). */
function seededBlank(settings: UserSettings): SystemSecurityPlan {
  const blank = applyDocumentDefaults(createBlankSsp(), settings);
  return settings.ssp.seedThisSystemComponent ? withThisSystemComponent(blank) : blank;
}

/** Write one SSP plan. Each plan targets a distinct SSP record (unique correlation key per batch),
 * so these writes have no ordering dependency on each other and can run concurrently. */
async function applySspPlan(
  repo: ArtifactRepository<SystemSecurityPlan>,
  existing: StoredArtifact<SystemSecurityPlan>[],
  plan: BootstrapSspPlan,
  settings: UserSettings,
  mode: ApplyMode,
  profile: ProfileRef | undefined,
  groupUuids: readonly string[] | undefined,
  people: Directory,
  assigned: ReadonlySet<string>,
  need: NeedFacts,
): Promise<{ outcome: 'created' | 'updated'; kept: number }> {
  const title = plan.systemCharacteristics.systemName;
  /** `before`: the stored SSP, if this one continues it. */
  const connect = async (ssp: SystemSecurityPlan, before?: SystemSecurityPlan): Promise<SystemSecurityPlan> => {
    if (profile) setImportProfile(ssp, profile);
    if (groupUuids) joinPlannedGroups(ssp, groupUuids);
    const owned = await withOwner(ssp, plan.owner, people, before);
    return withNeedInSsp(plan.responsibilities ? await assignInSsp(owned, plan.responsibilities, before, assigned) : owned, need);
  };
  const match = findSspByCorrelationKey(existing, plan.correlationKey);

  if (match && mode === 'update') {
    const current = match.artifact;
    const merged = mergeControlImplementation(
      current.controlImplementation,
      plan.controlImplementation,
      plan.withdrawnControlIds,
    );
    const next: SystemSecurityPlan = structuredClone({
      ...current,
      metadata: { ...current.metadata, title: hasGeneratedName(current) ? title : current.metadata.title },
      systemCharacteristics: withSystemIds(
        mergeSystemCharacteristics(current, plan.systemCharacteristics, plan.informationTypesElsewhere),
        current.systemCharacteristics?.systemIds,
        match.uuid,
      ),
      controlImplementation: merged.controlImplementation,
      // inventory-items are regenerated like system-characteristics; components/users stay a manual,
      // post-bootstrap step (ADR-0026, ADR-0031).
      systemImplementation: {
        ...current.systemImplementation,
        inventoryItems: withKnownInventoryUuids(plan.inventoryItems, current.systemImplementation?.inventoryItems),
      },
    });
    await repo.update(match.uuid, await connect(next, current));
    return { outcome: 'updated', kept: merged.keptControlIds.length };
  }

  const blank = seededBlank(settings);
  if (match) {
    // recreate: fresh content, same identity.
    const current = match.artifact;
    const next: SystemSecurityPlan = {
      ...blank,
      uuid: current.uuid,
      metadata: { ...structuredClone(current.metadata), title },
      systemCharacteristics: withSystemIds(
        withDecisionsOf(current, plan.systemCharacteristics),
        current.systemCharacteristics?.systemIds,
        match.uuid,
      ),
      controlImplementation: plan.controlImplementation,
      systemImplementation: {
        ...blank.systemImplementation,
        inventoryItems: withKnownInventoryUuids(plan.inventoryItems, current.systemImplementation?.inventoryItems),
      },
    };
    await repo.update(match.uuid, await connect(next));
    return { outcome: 'updated', kept: 0 };
  }

  const next = await connect({
    ...blank,
    metadata: { ...blank.metadata, title },
    systemCharacteristics: withSystemIds(
      plan.systemCharacteristics,
      blank.systemCharacteristics.systemIds,
      blank.uuid,
    ),
    controlImplementation: plan.controlImplementation,
    systemImplementation: { ...blank.systemImplementation, inventoryItems: plan.inventoryItems },
  });
  await repo.create({
    uuid: blank.uuid,
    type: 'systemSecurityPlan',
    origin: 'user',
    artifact: next,
  });
  return { outcome: 'created', kept: 0 };
}

export interface ExistingSsps {
  /** How many stored SSPs a run of these plans would change (drives the re-run question, §3). */
  existing: number;
  /** Those of them that follow another profile today: their requirements and figures will change (§3a). */
  otherBaseline: { ssp: string; from: string; to: string }[];
}

export async function existingBootstrapSsps(
  plans: readonly BootstrapSspPlan[],
  profilePlans: readonly BootstrapProfilePlan[],
): Promise<ExistingSsps> {
  const [ssps, profiles] = await Promise.all([
    ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
  ]);
  /** The profile a plan's SSP will import: a stored one, or the title of one still to be made. */
  const next = (baseline: BaselineRef): { uuid?: string; title: string } => {
    if (baseline.kind === 'profile') return { uuid: baseline.profileUuid, title: baseline.title };
    const stored = findProfileByCorrelationKey(profiles, baseline.correlationKey);
    return stored
      ? { uuid: stored.uuid, title: stored.artifact.metadata.title }
      : { title: profilePlans.find((p) => p.correlationKey === baseline.correlationKey)?.title ?? '' };
  };
  const found: ExistingSsps = { existing: 0, otherBaseline: [] };
  for (const plan of plans) {
    const match = findSspByCorrelationKey(ssps, plan.correlationKey);
    if (!match) continue;
    found.existing++;
    const today = resolveSspImportProfile(match.artifact.importProfile, match.artifact.backMatter, profiles, match.identity?.libraryPath);
    if (!plan.baseline || today.status !== 'workspace') continue;
    const to = next(plan.baseline);
    if (to.uuid !== today.profile.uuid) {
      found.otherBaseline.push({ ssp: match.artifact.metadata.title, from: today.profile.artifact.metadata.title, to: to.title });
    }
  }
  return found;
}

export async function applyBootstrapPlans(
  generated: BootstrapSspPlan[],
  options: ApplyOptions = {},
): Promise<ApplyResult> {
  const started = performance.now();
  const plans = await Promise.all(generated.map(async (plan) => ({ ...plan, systemCharacteristics: await withInformationTypeUuids(plan.systemCharacteristics) })));
  const mode = options.mode ?? 'update';
  const sspRepo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const profileRepo = ArtifactRepository.forType<Profile>('profile');
  const [existingSsps, profileWorkspace, settings, people, need] = await Promise.all([
    sspRepo.getAll(),
    loadProfileWorkspace(),
    loadUserSettings(),
    loadPeople(),
    getNeedFacts(),
  ]);

  // Profiles first: the SSPs reference them.
  const profileOutcomes = await Promise.all(
    (options.profiles ?? []).map(async (p) => ({
      key: p.correlationKey,
      ...(await applyProfilePlan(profileRepo, profileWorkspace, p, settings)),
    })),
  );
  const groups = await createPlannedGroups(plans.flatMap((p) => (p.groups ? [p.groups] : [])));
  const profileRefs = new Map(profileOutcomes.map((o) => [o.key, o.ref]));
  const assignedIn = new Map(profileOutcomes.map((o) => [o.key, o.assigned]));

  const sspOutcomes = await Promise.all(
    plans.map((plan) => {
      const profile = baselineProfile(plan.baseline, profileRefs);
      if (plan.baseline && !profile) {
        throw new Error(
          `Bootstrap plan "${plan.correlationKey}" names baseline profile "${plan.baseline.kind === 'generated' ? plan.baseline.correlationKey : plan.baseline.profileUuid}", which was not planned.`,
        );
      }
      return applySspPlan(sspRepo, existingSsps, plan, settings, mode, profile, plan.groups?.map((g) => groups.byKey.get(g.key)!.uuid), people,
        (plan.baseline?.kind === 'generated' && assignedIn.get(plan.baseline.correlationKey)) || new Set(), need);
    }),
  );

  const result: ApplyResult = {
    created: sspOutcomes.filter((o) => o.outcome === 'created').length,
    updated: sspOutcomes.filter((o) => o.outcome === 'updated').length,
    profilesCreated: profileOutcomes.filter((o) => o.outcome === 'created').length,
    profilesUpdated: profileOutcomes.filter((o) => o.outcome === 'updated').length,
    keptControls: sspOutcomes.reduce((sum, o) => sum + o.kept, 0),
    groupsCreated: groups.created,
    keptResponsibilities: profileOutcomes.reduce((sum, o) => sum + o.kept, 0),
  };
  logger.info('Bootstrap plans applied', BOOTSTRAP_APPLY_DECISION_IDS, {
    mode,
    ...result,
    durationMs: Math.round(performance.now() - started),
  });
  return result;
}
