/**
 * Whether a catalog is the resolved form of a profile, not a source of its own (ADR-0088). BSI's files do not say so themselves,
 * but the resolved catalog keeps the document-id of its profile. Catalogs of other tools may carry NIST's markers.
 * Decision IDs: ADR-0088, ADR-0046.
 */
import { documentIdKey } from '@/models/artifactIdentity';
import type { Metadata } from '@/models/oscalBase';
import type { StoredArtifact } from './db';
import { getLibraryManifest } from './libraryManifest';

const NIST_LINKS = new Set(['source-profile', 'source-profile-uuid']);

export function isResolvedCatalog(
  metadata: Metadata | undefined,
  context: { libraryPath?: string; documents?: readonly StoredArtifact[] } = {},
): boolean {
  if (context.libraryPath?.endsWith('-resolved_catalog.json')) return true;
  if (metadata?.links?.some((l) => NIST_LINKS.has(l.rel ?? ''))) return true;
  if (metadata?.props?.some((p) => p.name === 'resolution-tool')) return true;
  const ids = new Set((metadata?.documentIds ?? []).map(documentIdKey));
  if (ids.size === 0) return false;
  const shares = (identifiers: readonly string[]) => identifiers.some((identifier) => ids.has(documentIdKey({ identifier })));
  return (
    getLibraryManifest().entries.some((e) => e.artifactType === 'profile' && shares(e.documentIds ?? [])) ||
    (context.documents ?? []).some(
      (d) => d.type === 'profile' && shares(((d.artifact as { metadata?: Metadata }).metadata?.documentIds ?? []).map((x) => x.identifier)),
    )
  );
}
