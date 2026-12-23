/**
 * Loads the BSI library documents an environment names (ADR-0081 §5), always in the version the library has now. What the
 * workspace has, in whatever version, is neither fetched nor changed; one that cannot be loaded does not stop the others.
 * Decision IDs: ADR-0081, ADR-0005, ADR-0043.
 */
import type { StoredArtifact } from './db';
import { ArtifactRepository } from './artifactRepository';
import { adoptLibraryArtifact, loadLibraryArtifact, type LibraryDeps } from './libraryLoader';
import { getLibraryManifest, type LibraryManifestEntry } from './libraryManifest';
import { libraryDocumentIds } from './referenceResolution';
import { UpstreamLoadError, type UpstreamProblem } from './upstreamFetch';
import { sameDocument, storedIdentity, TALOS_DOCUMENT_ID_SCHEME } from '@/models/artifactIdentity';
import type { LibraryDocumentRef } from '@/models/libraryDocumentList';
import { OSCAL_WRAPPER_KEYS, type OscalArtifact, type OscalArtifactType } from '@/models/oscalBase';
import { logger } from '@/shared/logger';

/** The catalog alone has 6 MB: more time than the usual 10 s. */
const TIMEOUT_MS = 60_000;

export interface LibraryDocumentResult {
  ref: LibraryDocumentRef;
  outcome: 'added' | 'present' | 'failed';
  /** The workspace record; absent if it failed. */
  uuid?: string;
  /** Why BSI's server did not deliver it. */
  problem?: UpstreamProblem;
}

export function libraryEntryOf(ref: LibraryDocumentRef, entries: readonly LibraryManifestEntry[]): LibraryManifestEntry | undefined {
  const ofType = entries.filter((e) => e.artifactType === OSCAL_WRAPPER_KEYS[ref.type]);
  const id = ref.documentId?.toLowerCase();
  return (
    (id ? ofType.find((e) => libraryDocumentIds(e).some((d) => d.toLowerCase() === id)) : undefined) ??
    (ref.path ? ofType.find((e) => e.path === ref.path) : undefined)
  );
}

export function libraryDocumentRef(type: OscalArtifactType, entry: LibraryManifestEntry): LibraryDocumentRef {
  const documentId = entry.documentIds?.[0];
  return { type, title: entry.title, ...(documentId ? { documentId } : { path: entry.path }) };
}

/** True for a library document nobody edited: every save in TALOS gives it another root uuid (ADR-0062). */
export function isUnchangedLibraryRecord({ identity, versionUuid }: Pick<StoredArtifact, 'identity' | 'versionUuid'>): boolean {
  return Boolean(identity?.libraryPath && versionUuid && identity.sourceUuids?.includes(versionUuid));
}

async function inWorkspace(type: OscalArtifactType, entry: LibraryManifestEntry): Promise<string | undefined> {
  const facts = {
    documentIds: (entry.documentIds ?? []).map((identifier) => ({ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier })),
    uuids: entry.uuid ? [entry.uuid.toLowerCase()] : [],
    libraryPath: entry.path,
  };
  const records = await ArtifactRepository.forType<OscalArtifact>(type).getAll();
  return records.find((r) => sameDocument(facts, storedIdentity(r)))?.uuid;
}

export async function loadLibraryDocuments(
  refs: readonly LibraryDocumentRef[],
  { deps = {}, onProgress }: { deps?: LibraryDeps; onProgress?: (done: number) => void } = {},
): Promise<LibraryDocumentResult[]> {
  const start = performance.now();
  const { entries } = getLibraryManifest();
  const results: LibraryDocumentResult[] = [];
  // One after the other: each is several MB of JSON, and all of them at once would hold up the page.
  for (const ref of refs) {
    results.push(await loadOne(ref, entries, deps));
    onProgress?.(results.length);
  }
  const count = (outcome: LibraryDocumentResult['outcome']) => results.filter((r) => r.outcome === outcome).length;
  logger.info('Library documents of an environment loaded', ['ADR-0081', 'ADR-0005'], {
    added: count('added'),
    present: count('present'),
    failed: count('failed'),
    durationMs: Math.round(performance.now() - start),
  });
  return results;
}

async function loadOne(ref: LibraryDocumentRef, entries: readonly LibraryManifestEntry[], deps: LibraryDeps): Promise<LibraryDocumentResult> {
  try {
    const entry = libraryEntryOf(ref, entries);
    if (!entry) throw new Error('The library does not list this document.');
    const present = await inWorkspace(ref.type, entry);
    if (present) return { ref, outcome: 'present', uuid: present };
    const loaded = await loadLibraryArtifact(entry, { timeoutMs: TIMEOUT_MS, ...deps });
    const { uuid } = await adoptLibraryArtifact(loaded);
    return { ref, outcome: 'added', uuid };
  } catch (error) {
    logger.error('Library document of an environment could not be loaded', ['ADR-0081', 'ADR-0039'], {
      type: ref.type,
      documentId: ref.documentId ?? ref.path,
      error: error instanceof Error ? error.message : String(error),
    });
    return { ref, outcome: 'failed', ...(error instanceof UpstreamLoadError ? { problem: error.problem } : {}) };
  }
}
