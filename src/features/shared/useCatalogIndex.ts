// Hook: load the workspace catalog+profile resolution index. Decision IDs: ADR-0016, ADR-0005, ADR-0032 (T-205), ADR-0055.
import { useEffect, useState } from 'react';
import type { CatalogIndex } from '@/data/catalogResolution';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';

/** `refreshKey`: change it to rebuild (e.g. after a source was resolved by adopting or uploading
 * its catalog, ADR-0054). */
export function useCatalogIndex(refreshKey = 0): CatalogIndex | null {
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  useEffect(() => {
    let active = true;
    void loadWorkspaceIndex().then((loaded) => {
      if (active) setIndex(loaded);
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);
  return index;
}
