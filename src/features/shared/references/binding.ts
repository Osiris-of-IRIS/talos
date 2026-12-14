// Binding a resolved reference (ADR-0054 §3, PO Q2 2026-12-14): what the reference records about its
// target, and saving the change on a read page. Decision IDs: ADR-0054.
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { BackMatter } from '@/models/oscalBase';
import type { BindTarget } from '@/models/portableReferences';
import { oscalMediaType } from '@/data/referenceResolution';

/** Applies the binding to a document and returns the new href for the referencing field. */
export type ReferenceBinder = (doc: { backMatter?: BackMatter }) => string;

/** What a bound reference records about its target (its document-ids, else its root uuid). */
export function bindTargetOf(target: StoredArtifact): BindTarget {
  const a = target.artifact as { uuid?: string; metadata?: { title?: string; documentIds?: BindTarget['documentIds'] } };
  const ids = a.metadata?.documentIds ?? [];
  return {
    documentIds: ids.length > 0 ? ids : [{ identifier: a.uuid ?? target.uuid }],
    title: a.metadata?.title ?? '',
    mediaType: oscalMediaType(target.type),
  };
}

/**
 * Apply `mutate` to a copy of a stored document, set `last-modified` and save it — how a read page
 * remembers a resolved reference (the document changed, so OSCAL requires a new last-modified).
 */
export async function saveResolvedReference<T extends { metadata: { lastModified?: string } }>(
  record: StoredArtifact<T>,
  mutate: (draft: T) => void,
): Promise<void> {
  const draft = structuredClone(record.artifact);
  mutate(draft);
  draft.metadata.lastModified = new Date().toISOString();
  await ArtifactRepository.forType<T>(record.type).update(record.uuid, draft);
}
