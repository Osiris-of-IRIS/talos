/**
 * Identity-aware import (ADR-0043): the one place where an uploaded file (createArtifactStore) or an
 * adopted BSI library file (libraryLoader) becomes a stored record. Decides with the pure rules of
 * `src/models/artifactIdentity.ts` against the stored records of the same artifact type, asks the
 * caller's resolver when a choice is needed, writes, logs one structured record with decision_ids
 * per import and counts outcomes.
 *
 *  - no match → new record (`new`);
 *  - same document, same version → nothing written (`already-loaded`);
 *  - same document, other version → ask: update in place (record uuid kept → `updated`), keep both
 *    (`kept-both`) or cancel (`cancelled`); without a resolver: cancel (never overwrite unasked);
 *  - several matches, none the same version → ask: keep both or cancel (`conflict`); never updated.
 *
 * A document without document-ids gets a TALOS document-id whose identifier is the uuid it arrived
 * with (or the matched record's TALOS id), so it keeps its identity through export and re-import.
 * Decision IDs: ADR-0043, ADR-0004, ADR-0005, ADR-0003.
 */
import { ArtifactRepository } from './artifactRepository';
import type { Origin, StoredArtifact, StoredIdentity } from './db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import {
  IDENTITY_DECISION_IDS,
  TALOS_DOCUMENT_ID_SCHEME,
  decideIdentity,
  isTalosDocumentId,
  mergeDocumentIds,
  type IdentityTier,
} from '@/models/artifactIdentity';
import { logger } from '@/shared/logger';

export type IdentitySource = 'upload' | 'library';

export interface IdentityImportRequest<T = unknown> {
  type: OscalArtifactType;
  /** Parsed app model of the incoming document (owned by the import; may be reused). */
  artifact: T;
  origin: Origin;
  source: IdentitySource;
  /** BSI library path, for adopts (identity fallback, ADR-0043 tier 3). */
  libraryPath?: string;
}

/** What the user is shown about one document in the dialog. */
export interface IdentityPromptDoc {
  uuid?: string;
  title: string;
  version?: string;
  lastModified?: string;
}

export type IdentityPrompt =
  | {
      kind: 'other-version';
      type: OscalArtifactType;
      incoming: IdentityPromptDoc;
      existing: IdentityPromptDoc;
      /** the incoming document was last modified before the stored one */
      incomingOlder: boolean;
    }
  | {
      kind: 'conflict';
      type: OscalArtifactType;
      incoming: IdentityPromptDoc;
      matches: IdentityPromptDoc[];
    };

/** `update` is honoured for `other-version` only; for a conflict it counts as `cancel`. */
export type IdentityChoice = 'update' | 'keep-both' | 'cancel';
export type IdentityResolver = (prompt: IdentityPrompt) => Promise<IdentityChoice>;

export type IdentityOutcome =
  'new' | 'already-loaded' | 'updated' | 'kept-both' | 'conflict' | 'cancelled';

export interface IdentityImportResult {
  outcome: IdentityOutcome;
  /** The record the import ended in (new, existing or updated); undefined when nothing was written or matched. */
  uuid?: string;
  type: OscalArtifactType;
  tier: IdentityTier | null;
  incoming: IdentityPromptDoc;
  /** The matched stored record (already-loaded / updated / kept-both next to it). */
  existing?: IdentityPromptDoc;
}

export interface IdentityImportStats {
  byOutcome: Record<IdentityOutcome, number>;
  bySource: Record<IdentitySource, number>;
}

const OUTCOMES: IdentityOutcome[] = [
  'new',
  'already-loaded',
  'updated',
  'kept-both',
  'conflict',
  'cancelled',
];
let stats: IdentityImportStats = emptyStats();

function emptyStats(): IdentityImportStats {
  return {
    byOutcome: Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<IdentityOutcome, number>,
    bySource: { upload: 0, library: 0 },
  };
}

/** Per-outcome and per-source counters since app start (low-cardinality metric, like getUpstreamStats). */
export function getIdentityImportStats(): IdentityImportStats {
  return { byOutcome: { ...stats.byOutcome }, bySource: { ...stats.bySource } };
}

export function _resetIdentityImportStatsForTests(): void {
  stats = emptyStats();
}

/** True when the import wrote a record (new, updated, kept both) — it then gets the post-import checks. */
export function identityWroteRecord(result: Pick<IdentityImportResult, 'outcome'>): boolean {
  return result.outcome === 'new' || result.outcome === 'updated' || result.outcome === 'kept-both';
}

const cancelAll: IdentityResolver = async () => 'cancel';

function promptDoc(artifact: OscalArtifact, uuid?: string): IdentityPromptDoc {
  return {
    uuid: uuid ?? artifact.uuid,
    title: artifact.metadata?.title ?? '',
    version: artifact.metadata?.version,
    lastModified: artifact.metadata?.lastModified,
  };
}

function newUuid(): string {
  return globalThis.crypto.randomUUID();
}

/** Import one document with identity semantics (see file header). */
export async function importWithIdentity<T>(
  req: IdentityImportRequest<T>,
  resolve: IdentityResolver = cancelAll,
): Promise<IdentityImportResult> {
  const incoming = req.artifact as unknown as OscalArtifact;
  const repo = ArtifactRepository.forType<OscalArtifact>(req.type);
  const records = await repo.getAll();
  const decision = decideIdentity(incoming, records, req.libraryPath);
  const base = { type: req.type, incoming: promptDoc(incoming) };

  let result: IdentityImportResult;
  switch (decision.kind) {
    case 'new':
      result = {
        ...base,
        tier: null,
        outcome: 'new',
        uuid: await createRecord(repo, req, records, []),
      };
      break;
    case 'same-version':
      result = {
        ...base,
        tier: decision.tier,
        outcome: 'already-loaded',
        uuid: decision.existing.uuid,
        existing: promptDoc(decision.existing.artifact, decision.existing.uuid),
      };
      break;
    case 'other-version': {
      const existing = promptDoc(decision.existing.artifact, decision.existing.uuid);
      const choice = await resolve({
        kind: 'other-version',
        ...base,
        existing,
        incomingOlder: decision.incomingOlder,
      });
      const common = { ...base, tier: decision.tier, existing };
      if (choice === 'update') {
        result = {
          ...common,
          outcome: 'updated',
          uuid: await updateInPlace(repo, req, decision.existing),
        };
      } else if (choice === 'keep-both') {
        result = {
          ...common,
          outcome: 'kept-both',
          uuid: await createRecord(repo, req, records, [decision.existing]),
        };
      } else {
        result = { ...common, outcome: 'cancelled', uuid: decision.existing.uuid };
      }
      break;
    }
    case 'conflict': {
      const matches = decision.matches.map((m) => promptDoc(m.artifact, m.uuid));
      const choice = await resolve({ kind: 'conflict', ...base, matches });
      result =
        choice === 'keep-both'
          ? {
              ...base,
              tier: decision.tier,
              outcome: 'kept-both',
              uuid: await createRecord(repo, req, records, decision.matches),
            }
          : { ...base, tier: decision.tier, outcome: 'conflict' };
      break;
    }
  }

  stats.byOutcome[result.outcome]++;
  stats.bySource[req.source]++;
  const log = decision.kind === 'conflict' ? logger.warn : logger.info;
  log.call(logger, 'Artifact identity decision', IDENTITY_DECISION_IDS, {
    source: req.source,
    type: req.type,
    decision: decision.kind,
    tier: result.tier,
    outcome: result.outcome,
    matches:
      decision.kind === 'conflict' ? decision.matches.length : decision.kind === 'new' ? 0 : 1,
    uuid: result.uuid,
    ...(req.libraryPath ? { libraryPath: req.libraryPath } : {}),
  });
  return result;
}

/** A new record: adopt → fresh uuid (ADR-0005); upload → the document uuid unless another record holds it. */
async function createRecord(
  repo: ArtifactRepository<OscalArtifact>,
  req: IdentityImportRequest<unknown>,
  records: StoredArtifact<OscalArtifact>[],
  matched: StoredArtifact<OscalArtifact>[],
): Promise<string> {
  const incoming = req.artifact as OscalArtifact;
  const sourceUuid = incoming.uuid;
  const taken = records.some((r) => r.uuid === sourceUuid);
  const uuid = req.source === 'library' || taken ? newUuid() : sourceUuid;

  let documentIds = incoming.metadata.documentIds ?? [];
  if (documentIds.length === 0) {
    // Same document as `matched` (kept both): share its TALOS id; otherwise mint one from the uuid it arrived with.
    const inherited = matched.flatMap((m) =>
      (m.artifact.metadata.documentIds ?? []).filter(isTalosDocumentId),
    );
    documentIds =
      inherited.length > 0
        ? mergeDocumentIds([], inherited)
        : [{ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: sourceUuid }];
  }

  const identity: StoredIdentity = {
    ...(sourceUuid !== uuid ? { sourceUuids: [sourceUuid] } : {}),
    ...(req.libraryPath ? { libraryPath: req.libraryPath } : {}),
  };
  const artifact: OscalArtifact = {
    ...incoming,
    uuid,
    metadata: { ...incoming.metadata, documentIds },
  };
  await repo.create({
    uuid,
    type: req.type,
    origin: req.origin,
    artifact,
    ...(Object.keys(identity).length > 0 ? { identity } : {}),
  });
  return uuid;
}

/** Update in place: the incoming content under the existing record uuid; document-ids and source uuids accumulate. */
async function updateInPlace(
  repo: ArtifactRepository<OscalArtifact>,
  req: IdentityImportRequest<unknown>,
  existing: StoredArtifact<OscalArtifact>,
): Promise<string> {
  const incoming = req.artifact as OscalArtifact;
  let documentIds = mergeDocumentIds(
    incoming.metadata.documentIds ?? [],
    existing.artifact.metadata.documentIds ?? [],
  );
  if (documentIds.length === 0)
    documentIds = [{ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: existing.uuid }];
  const sourceUuids = [
    ...new Set([...(existing.identity?.sourceUuids ?? []), incoming.uuid]),
  ].filter((u) => u !== existing.uuid);
  const libraryPath = req.libraryPath ?? existing.identity?.libraryPath;
  const identity: StoredIdentity = {
    ...(sourceUuids.length > 0 ? { sourceUuids } : {}),
    ...(libraryPath ? { libraryPath } : {}),
  };
  const artifact: OscalArtifact = {
    ...incoming,
    uuid: existing.uuid,
    metadata: { ...incoming.metadata, documentIds },
  };
  await repo.replaceContent(existing.uuid, artifact, identity);
  return existing.uuid;
}
