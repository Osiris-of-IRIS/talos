/** The documents to continue with (ADR-0081 §3). Decision IDs: ADR-0081. */
import type { StoredArtifact } from '@/data/db';

const SHOWN = 5;

/** Changed documents first: loading an example or an environment stores many at once, and nobody worked on those. */
export function recentDocuments(records: readonly StoredArtifact[]): { edited: boolean; documents: StoredArtifact[] } {
  const changed = (r: StoredArtifact) => r.updatedAt > r.createdAt;
  const documents = [...records]
    .sort((a, b) => Number(changed(b)) - Number(changed(a)) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, SHOWN);
  return { edited: documents.some(changed), documents };
}
