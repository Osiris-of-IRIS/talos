/**
 * What updating a loaded catalog or profile in place would change (ADR-0055 §2): the control diff,
 * the SSPs that implement a dropped control, and the removed controls the record then keeps (§4).
 * Reads the workspace, writes nothing.
 * Decision IDs: ADR-0055, ADR-0043, ADR-0054.
 */
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import { diffControls, mergeRemovedControls, type ControlDiff } from '@/models/controlDiff';
import type { OscalArtifactType } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { ArtifactRepository } from './artifactRepository';
import { indexCatalogControls, indexControls, normalizeControlIdKey } from './catalogResolution';
import type { StoredArtifact } from './db';
import { profileSourceRecords, resolveProfileEffectiveControls } from './profileImportResolution';
import { resolveSspImportProfile } from './talosRules';

export interface AffectedSsp {
  uuid: string;
  title: string;
  /** Implemented requirements whose control the update removes / withdraws. */
  removed: number;
  withdrawn: number;
}

export type UpdatePreview =
  | { status: 'ready'; diff: ControlDiff; ssps: AffectedSsp[] }
  /** A profile whose catalogs are not (all) in the workspace: its controls are not known. */
  | { status: 'sources-missing' };

export interface UpdateImpact {
  preview: UpdatePreview;
  /** The record's `removedControls` after the update; undefined = leave as it is. */
  removedControls?: Control[];
}

/** Types with controls; others have no preview. */
export function hasUpdatePreview(type: OscalArtifactType): boolean {
  return type === 'catalog' || type === 'profile';
}

function affectedSsps(
  ssps: StoredArtifact<SystemSecurityPlan>[],
  diff: ControlDiff,
  after: ReadonlyMap<string, Control>,
  updatedUuid: string,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): AffectedSsp[] {
  const removed = indexControls(diff.removed);
  const withdrawn = indexControls(diff.withdrawn);
  const buildsOnUpdated = new Map<string, boolean>();
  const out: AffectedSsp[] = [];
  for (const { uuid, artifact } of ssps) {
    const keys = (artifact.controlImplementation?.implementedRequirements ?? []).map((r) => normalizeControlIdKey(r.controlId));
    const counts = {
      // An id that also is the `_{uuid}` form of a control still there keeps resolving (ADR-0021).
      removed: keys.filter((k) => removed.has(k) && !after.has(k)).length,
      withdrawn: keys.filter((k) => withdrawn.has(k)).length,
    };
    if (counts.removed + counts.withdrawn === 0) continue;
    const baseline = resolveSspImportProfile(artifact.importProfile, artifact.backMatter, profiles);
    if (baseline.status !== 'workspace') continue;
    let builds = buildsOnUpdated.get(baseline.profile.uuid);
    if (builds === undefined) {
      builds = profileSourceRecords(baseline.profile, catalogs, profiles).some((r) => r.uuid === updatedUuid);
      buildsOnUpdated.set(baseline.profile.uuid, builds);
    }
    if (builds) out.push({ uuid, title: artifact.metadata.title, ...counts });
  }
  return out;
}

export interface ControlChange {
  diff: ControlDiff;
  after: Map<string, Control>;
  /** The record's `removedControls` after the change. */
  removedControls: Control[];
}

function controlChange(existing: StoredArtifact, before: Map<string, Control>, after: Map<string, Control>): ControlChange {
  const diff = diffControls(before, after);
  return { diff, after, removedControls: mergeRemovedControls(existing.removedControls, diff.removed, after) };
}

/** How a change of a profile changes its effective controls; undefined if a source is missing. */
export function profileControlChange(
  existing: StoredArtifact<Profile>,
  updated: StoredArtifact<Profile>,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): ControlChange | undefined {
  const nextProfiles = profiles.map((p) => (p.uuid === updated.uuid ? updated : p));
  const old = resolveProfileEffectiveControls(existing.artifact, catalogs, profiles);
  const next = resolveProfileEffectiveControls(updated.artifact, catalogs, nextProfiles);
  if (old.hasUnresolved || next.hasUnresolved) return undefined;
  return controlChange(existing, old.controlsById, next.controlsById);
}

/** `updated` is the record as it would be stored: same uuid, incoming content. */
export async function computeUpdateImpact(
  type: OscalArtifactType,
  existing: StoredArtifact,
  updated: StoredArtifact,
): Promise<UpdateImpact> {
  const [catalogs, profiles, ssps] = await Promise.all([
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
    ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
  ]);
  const change =
    type === 'catalog'
      ? controlChange(existing, indexCatalogControls(existing.artifact as Catalog), indexCatalogControls(updated.artifact as Catalog))
      : profileControlChange(existing as StoredArtifact<Profile>, updated as StoredArtifact<Profile>, catalogs, profiles);
  if (!change) return { preview: { status: 'sources-missing' } };
  const { diff, after, removedControls } = change;
  return {
    preview: { status: 'ready', diff, ssps: affectedSsps(ssps, diff, after, updated.uuid, catalogs, profiles) },
    removedControls,
  };
}
