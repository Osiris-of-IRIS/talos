/**
 * Bring the target of an unresolved reference into the workspace (ADR-0054 §2; PO Q1 2026-12-14):
 * from an uploaded file's text or from a URL. Both go through the identity import (ADR-0043), so
 * the same document is never added twice; the result is the stored record the reference should
 * point to. A URL is fetched like an upload (`fetchUpstream`: retries, timeout); the caller records
 * it as a plain link when the download fails.
 */
import type { OscalArtifactType } from '@/models/oscalBase';
import { logger } from '@/shared/logger';
import { ArtifactRepository } from './artifactRepository';
import type { StoredArtifact } from './db';
import { parseOscalUpload } from './fileIo';
import { importWithIdentity, type IdentityImportResult, type IdentityResolver } from './identityImport';
import { fetchUpstream, type UpstreamFetchDeps } from './upstreamFetch';
import { fileNameOf, REFERENCE_DECISION_IDS } from './referenceResolution';

export class ReferenceImportError extends Error {
  constructor(
    message: string,
    readonly code: 'wrong-type' | 'not-imported',
    readonly params: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ReferenceImportError';
  }
}

/** Import OSCAL JSON `text` as the target of a reference; throws `ReferenceImportError` for a type
 * the reference cannot point to or when nothing was written or matched (cancelled).
 * `onImported` gets the import's result (its BSI rules check runs on, ADR-0061). */
export async function importReferenceTarget(
  text: string,
  targetTypes: readonly OscalArtifactType[],
  resolve?: IdentityResolver,
  from: 'upload' | 'url' = 'upload',
  onImported?: (result: IdentityImportResult) => void,
  fileName?: string,
): Promise<StoredArtifact> {
  const parsed = parseOscalUpload(text);
  if (!targetTypes.includes(parsed.type)) {
    throw new ReferenceImportError(`Expected ${targetTypes.join(' or ')}, got ${parsed.type}.`, 'wrong-type', {
      got: parsed.type,
    });
  }
  const result = await importWithIdentity(
    { type: parsed.type, artifact: parsed.record.artifact, origin: parsed.record.origin, source: 'upload', document: parsed.document, ...(fileName ? { fileName } : {}) },
    resolve,
  );
  onImported?.(result);
  const record = result.uuid ? await ArtifactRepository.forType(parsed.type).get(result.uuid) : undefined;
  if (!record) throw new ReferenceImportError('Nothing was imported.', 'not-imported');
  logger.info('Reference target imported', REFERENCE_DECISION_IDS, {
    from,
    type: parsed.type,
    outcome: result.outcome,
    uuid: record.uuid,
  });
  return record;
}

/** Fetch `url` and import it as the target of a reference. Network errors propagate (the caller
 * then records the URL as a link). */
export async function importReferenceTargetFromUrl(
  url: string,
  targetTypes: readonly OscalArtifactType[],
  resolve?: IdentityResolver,
  deps?: UpstreamFetchDeps,
  onImported?: (result: IdentityImportResult) => void,
): Promise<StoredArtifact> {
  const doc = await fetchUpstream(url, 'json', { retries: 0, ...deps });
  return importReferenceTarget(JSON.stringify(doc), targetTypes, resolve, 'url', onImported, fileNameOf(url));
}
