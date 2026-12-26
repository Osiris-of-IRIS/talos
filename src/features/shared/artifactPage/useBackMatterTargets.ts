// The documents of the workspace that the back-matter of `record` names, read once the tab is open. Decision IDs: ADR-0111, ADR-0067.
import { useEffect, useState } from 'react';
import { backMatterTargets, DOCUMENT_TYPES } from '@/data/backMatterTargets';
import type { StoredArtifact } from '@/data/db';
import { workspaceDocuments } from '@/data/workspaceDocuments';
import { logger } from '@/shared/logger';

const NONE: ReadonlyMap<string, StoredArtifact> = new Map();

export function useBackMatterTargets(record: StoredArtifact): ReadonlyMap<string, StoredArtifact> {
  const [targets, setTargets] = useState(NONE);
  useEffect(() => {
    let active = true;
    workspaceDocuments(DOCUMENT_TYPES)
      .then((pool) => {
        if (active) setTargets(backMatterTargets(record, pool));
      })
      // The entries are complete without the links.
      .catch((e: unknown) => logger.warn('Back-matter shown without links to the workspace', ['ADR-0111'], { event: 'back_matter_targets_failed', component: 'BackMatterView', error: String(e) }));
    return () => {
      active = false;
    };
  }, [record]);
  return targets;
}
