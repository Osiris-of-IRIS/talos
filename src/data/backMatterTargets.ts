/**
 * Which stored document each back-matter entry names (ADR-0111 §1), found with the shared resolver. A title is no proof here, and several
 * matches give none, only their number: a link must not lead to the wrong document. What the document uses the entry for narrows the kind: BSI gives a profile
 * and its catalog one document-id. Pure; one pass over `pool`, then entries × documents. Decision IDs: ADR-0111, ADR-0067.
 */
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { OSCAL_WRAPPER_KEYS } from '@/models/oscalBase';
import { referencesOf, type ArtifactReference } from './artifactReferences';
import type { StoredArtifact } from './db';
import { candidateFromRecord, isCertainTier, resolveReference } from './referenceResolution';

export const DOCUMENT_TYPES = Object.keys(OSCAL_WRAPPER_KEYS) as OscalArtifactType[];

export interface BackMatterTarget {
  /** The document the entry names; absent when several fit, which only the user can settle. */
  document: StoredArtifact | undefined;
  /** How many documents fit. */
  count: number;
  /** What the document uses the entry for, if it is a reference. */
  reference: ArtifactReference | undefined;
}

/** By the uuid of the back-matter resource; entries that fit no document are left out. */
export function backMatterTargets(record: StoredArtifact, pool: readonly StoredArtifact[]): Map<string, BackMatterTarget> {
  const artifact = record.artifact as OscalArtifact;
  const targets = new Map<string, BackMatterTarget>();
  const resources = artifact.backMatter?.resources ?? [];
  if (resources.length === 0) return targets;
  const candidates = pool.filter((r) => r.uuid !== record.uuid).map((r) => candidateFromRecord(r));
  const uses = new Map(referencesOf(record.type, artifact).map((r) => [r.href, r]));
  for (const { uuid } of resources) {
    const href = `#${uuid}`;
    const reference = uses.get(href);
    const found = resolveReference(
      { href, backMatter: artifact.backMatter, baseLibraryPath: record.identity?.libraryPath },
      { targetTypes: reference?.targetTypes ?? DOCUMENT_TYPES, candidates },
    );
    if (found.status !== 'resolved' && found.status !== 'ambiguous') continue;
    const matches = found.status === 'resolved' ? [found.match] : found.candidates;
    const tier = found.status === 'resolved' ? found.match.tier : found.tier;
    if (!isCertainTier(tier) && (tier === 'title' || reference?.needsId)) continue;
    const only = matches.length === 1 ? matches[0]! : undefined;
    targets.set(uuid, { document: only?.kind === 'workspace' ? only.value : undefined, count: matches.length, reference });
  }
  return targets;
}
