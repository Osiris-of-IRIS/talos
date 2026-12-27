// The part of the workspace a program may read (ADR-0092): all of it, or the SSPs the user chose and what belongs to them, and what BSI
// publishes. Nothing says that there is more. Decision IDs: ADR-0092, ADR-0079.
import { ArtifactRepository } from '@/data/artifactRepository';
import { sspOfPoam, sspOfResults } from '@/data/assessedSsp';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { getDb, type StoredArtifact } from '@/data/db';
import { resolveSspImportProfile } from '@/data/talosRules';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { OscalArtifactType } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Sharing } from './store';

const all = <T>(type: OscalArtifactType) => ArtifactRepository.forType<T>(type).getAll();
type Titled = { metadata: { title: string } };

export const assetIdsOf = (ssp: SystemSecurityPlan) =>
  (ssp.systemImplementation.inventoryItems ?? []).flatMap((i) => i.props?.find((p) => p.name === 'asset-id')?.value ?? []);

export async function visibleWorkspace(sharing: Sharing) {
  const [ssps, plans, results, poams, profiles, assets, ...others] = await Promise.all([
    all<SystemSecurityPlan>('systemSecurityPlan'),
    all<AssessmentPlan>('assessmentPlan'),
    all<AssessmentResults>('assessmentResults'),
    all<PlanOfActionAndMilestones>('planOfActionAndMilestones'),
    all<Profile>('profile'),
    getDb().then((db) => db.getAll('assets')),
    all<Titled>('catalog'),
    all<Titled>('componentDefinition'),
    all<Titled>('mappingCollection'),
  ]);
  const chosen = new Set(sharing.ssps);
  const isChosen = (ssp: StoredArtifact | undefined) => sharing.all || (ssp !== undefined && chosen.has(ssp.uuid));
  const published = (r: StoredArtifact) => sharing.all || r.origin === 'library';

  const shared = ssps.filter(isChosen);
  const itsProfiles = new Set(
    shared.flatMap((r) => {
      const found = resolveSspImportProfile(r.artifact.importProfile, r.artifact.backMatter, profiles, r.identity?.libraryPath);
      return found.status === 'workspace' ? [found.profile.uuid] : [];
    }),
  );
  const itsAssets = new Set(shared.flatMap((r) => assetIdsOf(r.artifact)));
  return {
    ssps: shared,
    plans: plans.filter((p) => isChosen(resolvePlanSsp(p.artifact, ssps))),
    results: results.filter((r) => isChosen(sspOfResults(r.artifact, plans, ssps))),
    poams: poams.filter((p) => isChosen(sspOfPoam(p.artifact, ssps) || undefined)),
    profiles: profiles.filter((p) => published(p) || itsProfiles.has(p.uuid)),
    assets: assets.filter((a) => sharing.all || itsAssets.has(a.assetId)),
    others: others.flat().filter(published) as StoredArtifact<Titled>[],
  };
}

/** The document of a page: whether the model may read it, and else the SSP to share for it. null: it does not exist. */
export async function documentInSight(type: OscalArtifactType, uuid: string, sharing: Sharing): Promise<{ title: string; readable: boolean; ssp?: string } | null> {
  const record = await ArtifactRepository.forType<Titled>(type).get(uuid);
  if (!record) return null;
  const { ssps, plans, results, poams } = await visibleWorkspace({ all: true, ssps: [] });
  const its =
    type === 'systemSecurityPlan'
      ? ssps.find((r) => r.uuid === uuid)
      : type === 'assessmentPlan'
        ? resolvePlanSsp(plans.find((r) => r.uuid === uuid)!.artifact, ssps)
        : type === 'assessmentResults'
          ? sspOfResults(results.find((r) => r.uuid === uuid)!.artifact, plans, ssps)
          : type === 'planOfActionAndMilestones'
            ? sspOfPoam(poams.find((r) => r.uuid === uuid)!.artifact, ssps) || undefined
            : undefined;
  const seen = await visibleWorkspace(sharing);
  const readable = [seen.ssps, seen.plans, seen.results, seen.poams, seen.profiles, seen.others].some((list) => list.some((r) => r.uuid === uuid));
  return { title: record.artifact.metadata.title, readable, ...(its ? { ssp: its.uuid } : {}) };
}
