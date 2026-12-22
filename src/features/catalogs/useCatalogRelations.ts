// Hook: the workspace's mappings as seen from one catalog. Without a mapping nothing more is loaded.
// Decision IDs: ADR-0073 §2.
import { useEffect, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import { mappingNames, relatedControls, type RelatedControls } from '@/data/mappingRelations';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { MappingCollection } from '@/models/mappingCollection';

export interface CatalogRelations {
  related: RelatedControls;
  names: Map<string, string>;
}

export function useCatalogRelations(catalogUuid: string): CatalogRelations | undefined {
  const [relations, setRelations] = useState<CatalogRelations>();
  useEffect(() => {
    let active = true;
    void (async () => {
      const mappings = await ArtifactRepository.forType<MappingCollection>('mappingCollection').getAll();
      if (mappings.length === 0) return;
      const index = await loadWorkspaceIndex();
      if (active) setRelations({ related: relatedControls(mappings, index, catalogUuid), names: mappingNames(mappings) });
    })();
    return () => {
      active = false;
    };
  }, [catalogUuid]);
  return relations;
}
