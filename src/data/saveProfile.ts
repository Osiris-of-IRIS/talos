/**
 * Saving an existing profile (ADR-0055 §4, amended 2026-12-19): besides its content, the record keeps
 * the controls the save dropped from its baseline, so SSPs can tell "deselected" from "added beyond the
 * baseline". Every path in TALOS that changes a stored profile's selection saves through here.
 * Decision IDs: ADR-0055, ADR-0032.
 */
import { logger } from '@/shared/logger';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import { ArtifactRepository } from './artifactRepository';
import type { StoredArtifact } from './db';
import { profileControlChange } from './updateImpact';

/** Workspace the caller has already loaded (the bootstrap assistant saves many profiles at once). */
export interface ProfileWorkspace {
  catalogs: StoredArtifact<Catalog>[];
  profiles: StoredArtifact<Profile>[];
}

export async function loadProfileWorkspace(): Promise<ProfileWorkspace> {
  const [catalogs, profiles] = await Promise.all([
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
  ]);
  return { catalogs, profiles };
}

export async function saveProfile(uuid: string, artifact: Profile, workspace?: ProfileWorkspace): Promise<void> {
  const { catalogs, profiles } = workspace ?? (await loadProfileWorkspace());
  const existing = profiles.find((p) => p.uuid === uuid);
  const change = existing && profileControlChange(existing, { ...existing, artifact }, catalogs, profiles);
  await ArtifactRepository.forType<Profile>('profile').update(uuid, artifact, change?.removedControls);
  if (change && change.diff.removed.length > 0) {
    logger.info('Profile saved with fewer controls', ['ADR-0055'], { uuid, removed: change.diff.removed.length });
  }
}
