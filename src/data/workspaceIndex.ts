/**
 * The workspace resolution index: every stored catalog, plus every stored profile with its effective
 * controls (T-205, T-206), whether it resolved completely and the controls its sources dropped in
 * updates (ADR-0055). Computed here, not in catalogResolution.ts, which stays free of any dependency
 * on profileImportResolution.ts (the reverse import exists).
 * Decision IDs: ADR-0016, ADR-0032, ADR-0054, ADR-0055.
 */
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import { ArtifactRepository } from './artifactRepository';
import { buildCatalogIndex, indexControls, referenceFactsOf, type CatalogIndex, type ProfileSourceEntry } from './catalogResolution';
import type { StoredArtifact } from './db';
import { profileSourceRecords, resolveProfileEffectiveControls } from './profileImportResolution';

export function buildWorkspaceIndex(
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): CatalogIndex {
  const entries = profiles.map((p): ProfileSourceEntry => {
    const { controlsById, hasUnresolved } = resolveProfileEffectiveControls(p.artifact, catalogs, profiles);
    const sources = profileSourceRecords(p, catalogs, profiles);
    const removed = sources.flatMap((r) => r.removedControls ?? []);
    return {
      uuid: p.uuid,
      title: p.artifact.metadata.title,
      controlsById,
      reference: referenceFactsOf(p),
      catalogUuids: sources.filter((r) => r.type === 'catalog').map((r) => r.uuid),
      complete: !hasUnresolved && (p.artifact.imports ?? []).length > 0,
      ...(removed.length > 0 ? { removedControlsById: indexControls(removed) } : {}),
    };
  });
  return buildCatalogIndex(catalogs, entries);
}

export async function loadWorkspaceIndex(): Promise<CatalogIndex> {
  const [catalogs, profiles] = await Promise.all([
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
  ]);
  return buildWorkspaceIndex(catalogs, profiles);
}
