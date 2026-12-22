// Mapping collections workspace store (read-only). Decision IDs: ADR-0071.
import { createArtifactStore } from '@/features/shared/createArtifactStore';
import type { MappingCollection } from '@/models/mappingCollection';

export const useMappingsStore = createArtifactStore<MappingCollection>(
  'mappingCollection',
  'mapping-collection',
);
