/** How much the workspace holds, counted without reading it. Decision IDs: ADR-0081, ADR-0004. */
import { OSCAL_WRAPPER_KEYS, type OscalArtifactType } from '@/models/oscalBase';
import { ArtifactRepository } from './artifactRepository';
import { getDb } from './db';

export interface WorkspaceSize {
  counts: Partial<Record<OscalArtifactType, number>>;
  assets: number;
}

export async function countWorkspace(): Promise<WorkspaceSize> {
  const types = Object.keys(OSCAL_WRAPPER_KEYS) as OscalArtifactType[];
  const [assets, ...numbers] = await Promise.all([
    getDb().then((db) => db.count('assets')),
    ...types.map((type) => ArtifactRepository.forType(type).count()),
  ]);
  return { counts: Object.fromEntries(types.map((type, i) => [type, numbers[i]!])), assets };
}
