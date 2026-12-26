/**
 * Which stored document each back-matter entry names (ADR-0111 §1), found with the shared resolver. A title is no proof here, and several
 * matches give none: a link must not lead to the wrong document. What the document uses the entry for narrows the kind: BSI gives a profile
 * and its catalog one document-id. Pure; one pass over `pool`, then entries × documents. Decision IDs: ADR-0111, ADR-0067.
 */
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { OSCAL_WRAPPER_KEYS } from '@/models/oscalBase';
import { referencesOf } from './artifactReferences';
import type { StoredArtifact } from './db';
import { candidateFromRecord, isCertainTier, resolveReference } from './referenceResolution';

export const DOCUMENT_TYPES = Object.keys(OSCAL_WRAPPER_KEYS) as OscalArtifactType[];

/** By the uuid of the back-matter resource. */
export function backMatterTargets(record: StoredArtifact, pool: readonly StoredArtifact[]): Map<string, StoredArtifact> {
  const artifact = record.artifact as OscalArtifact;
  const targets = new Map<string, StoredArtifact>();
  const resources = artifact.backMatter?.resources ?? [];
  if (resources.length === 0) return targets;
  const candidates = pool.filter((r) => r.uuid !== record.uuid).map((r) => candidateFromRecord(r));
  const uses = new Map(referencesOf(record.type, artifact).map((r) => [r.href, r]));
  for (const { uuid } of resources) {
    const href = `#${uuid}`;
    const use = uses.get(href);
    const found = resolveReference(
      { href, backMatter: artifact.backMatter, baseLibraryPath: record.identity?.libraryPath },
      { targetTypes: use?.targetTypes ?? DOCUMENT_TYPES, candidates },
    );
    if (found.status !== 'resolved' || found.match.kind !== 'workspace') continue;
    const { tier, value } = found.match;
    if (isCertainTier(tier) || (tier !== 'title' && !use?.needsId)) targets.set(uuid, value);
  }
  return targets;
}
