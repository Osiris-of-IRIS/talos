// The documents of the workspace that the back-matter of `record` names, read once the tab is open. Decision IDs: ADR-0111, ADR-0067.
import { useEffect, useState } from 'react';
import { backMatterTargets, DOCUMENT_TYPES, type BackMatterTarget } from '@/data/backMatterTargets';
import type { StoredArtifact } from '@/data/db';
import { workspaceDocuments } from '@/data/workspaceDocuments';
import { logger } from '@/shared/logger';

interface Found {
  targets: ReadonlyMap<string, BackMatterTarget>;
  /** The stored documents. */
  pool: readonly StoredArtifact[];
}
const NONE: Found = { targets: new Map(), pool: [] };

export function useBackMatterTargets(record: StoredArtifact): Found {
  const [found, setFound] = useState(NONE);
  useEffect(() => {
    let active = true;
    workspaceDocuments(DOCUMENT_TYPES)
      .then((pool) => {
        if (active) setFound({ targets: backMatterTargets(record, pool), pool });
      })
      // The entries are complete without the links.
      .catch((e: unknown) => logger.warn('Back-matter shown without links to the workspace', ['ADR-0111'], { event: 'back_matter_targets_failed', component: 'BackMatterView', error: String(e) }));
    return () => {
      active = false;
    };
  }, [record]);
  return found;
}
