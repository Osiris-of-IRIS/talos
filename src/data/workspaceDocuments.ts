/**
 * The stored documents of some types, read once per workspace change: a list page checks every row
 * against the workspace (ADR-0067 §3), and reading the catalogs for each row would take seconds. Every
 * write in this tab invalidates it (`workspaceRevision`); a change made in another tab is seen after
 * MAX_AGE_MS. The records are shared: never change them. Decision IDs: ADR-0067, ADR-0004.
 */
import type { OscalArtifactType } from '@/models/oscalBase';
import { ArtifactRepository } from './artifactRepository';
import { workspaceRevision, type StoredArtifact } from './db';

const MAX_AGE_MS = 5000;
const cache = new Map<OscalArtifactType, { revision: string; readAt: number; records: Promise<StoredArtifact[]> }>();

function read(type: OscalArtifactType): Promise<StoredArtifact[]> {
  const revision = workspaceRevision();
  const cached = cache.get(type);
  if (cached && cached.revision === revision && Date.now() - cached.readAt < MAX_AGE_MS) return cached.records;
  const records = ArtifactRepository.forType(type).getAll();
  const entry = { revision, readAt: Date.now(), records };
  cache.set(type, entry);
  records.catch(() => {
    if (cache.get(type) === entry) cache.delete(type);
  });
  return records;
}

export async function workspaceDocuments(types: readonly OscalArtifactType[]): Promise<StoredArtifact[]> {
  return (await Promise.all(types.map(read))).flat();
}
