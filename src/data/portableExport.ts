/**
 * Export-time portable references (ADR-0054 §4, PO Q4 2026-12-14): before a download is validated
 * and written, every back-matter resource that names a workspace document by TALOS's internal
 * record uuid is rewritten to that document's own document-id(s) plus a link. The stored record is
 * never changed. The export also gets the root uuid of the document's current version (ADR-0062). Used by single and bulk downloads alike, so what is validated is what is written
 * (ADR-0040 §5).
 */
import { libraryRawUrl } from '@/config';
import type { OscalArtifactType } from '@/models/oscalBase';
import { makeReferencesPortable, type PortableTarget } from '@/models/portableReferences';
import { ArtifactRepository } from './artifactRepository';
import type { StoredArtifact } from './db';
import { defaultFilename } from './fileIo';
import { oscalMediaType } from './referenceResolution';

/** Document types other documents can reference. */
const REFERENCEABLE: OscalArtifactType[] = [
  'catalog',
  'profile',
  'componentDefinition',
  'systemSecurityPlan',
  'assessmentPlan',
  'assessmentResults',
];

/** How `record` is named outside TALOS: its document-ids (else its root uuid) and a link. */
export function portableTargetFor(record: StoredArtifact): PortableTarget {
  const a = record.artifact as { uuid?: string; metadata?: { documentIds?: PortableTarget['documentIds'] } };
  const ids = a.metadata?.documentIds ?? [];
  const libraryPath = record.identity?.libraryPath;
  return {
    documentIds: ids.length > 0 ? ids : [{ identifier: a.uuid ?? record.uuid }],
    rlink: {
      href: libraryPath ? libraryRawUrl(libraryPath) : defaultFilename(record),
      mediaType: oscalMediaType(record.type),
    },
  };
}

/** Portable targets of every workspace document, keyed by record and root uuid (lower-cased). */
export async function loadPortableTargets(): Promise<Map<string, PortableTarget>> {
  const all = (await Promise.all(REFERENCEABLE.map((t) => ArtifactRepository.forType(t).getAll()))).flat();
  const targets = new Map<string, PortableTarget>();
  for (const record of all) {
    const target = portableTargetFor(record);
    targets.set(record.uuid.toLowerCase(), target);
    const root = (record.artifact as { uuid?: string }).uuid;
    if (root && !targets.has(root.toLowerCase())) targets.set(root.toLowerCase(), target);
  }
  return targets;
}

/** The record as it is exported: references made portable, and the root uuid of its current version
 * (ADR-0062) instead of the record's key. */
export async function toPortableRecord<T>(
  record: StoredArtifact<T>,
  targets?: ReadonlyMap<string, PortableTarget>,
): Promise<StoredArtifact<T>> {
  const map = targets ?? (await loadPortableTargets());
  const portable = makeReferencesPortable(record.artifact as object, map) as T;
  const artifact = record.versionUuid ? { ...portable, uuid: record.versionUuid } : portable;
  return artifact === record.artifact ? record : { ...record, artifact };
}

/** Bulk variant: one workspace read for all records. */
export async function toPortableRecords(records: StoredArtifact[]): Promise<StoredArtifact[]> {
  const targets = await loadPortableTargets();
  return Promise.all(records.map((r) => toPortableRecord(r, targets)));
}
