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
 * Before asking about another version of a catalog or profile it works out what an update would
 * change (ADR-0055); the update then keeps the dropped controls on the record.
 * The file as received is then checked against BSI's rules, without holding up the import (ADR-0061).
 * Decision IDs: ADR-0043, ADR-0055, ADR-0061, ADR-0004, ADR-0005, ADR-0003.
 */
import { isBsiLibraryPath } from '@/config';
import { ArtifactRepository } from './artifactRepository';
import type { Origin, StoredArtifact, StoredIdentity } from './db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import {
  IDENTITY_DECISION_IDS,
  TALOS_DOCUMENT_ID_SCHEME,
  decideIdentity,
  mergeDocumentIds,
  type IdentityTier,
} from '@/models/artifactIdentity';
import { logger } from '@/shared/logger';
import { BSI_RULES_DECISION_IDS, checkBsiRules, type BsiRulesOutcome } from './bsiRules';
import { computeUpdateImpact, hasUpdatePreview, type UpdateImpact, type UpdatePreview } from './updateImpact';

export type IdentitySource = 'upload' | 'library';

export interface IdentityImportRequest<T = unknown> {
  type: OscalArtifactType;
  /** Parsed app model of the incoming document (owned by the import; may be reused). */
  artifact: T;
  origin: Origin;
  source: IdentitySource;
  /** BSI library path, for adopts (identity fallback, ADR-0043 tier 3). */
  libraryPath?: string;
  /** Name of the uploaded file (ADR-0112). */
  fileName?: string;
  /** The file as received (wire form); given, BSI's rules are checked after the import (ADR-0061). */
  document?: unknown;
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
      /** What updating would change (ADR-0055); absent for types without controls or if it failed. */
      preview?: UpdatePreview;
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
  /** `updated` catalogs and profiles: how many controls the new version dropped (ADR-0055). */
  removedControls?: number;
  /** Set when a record was written from a `document`: the BSI rules check, which runs on after the
   * import and stores its result on the record. Never rejects (ADR-0061). */
  bsiRules?: Promise<BsiRulesOutcome>;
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
  let impact: UpdateImpact | undefined;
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
      const updated = updatedRecord(req, decision.existing);
      impact = await previewUpdate(req.type, decision.existing, updated);
      const choice = await resolve({
        kind: 'other-version',
        ...base,
        existing,
        incomingOlder: decision.incomingOlder,
        ...(impact ? { preview: impact.preview } : {}),
      });
      const common = { ...base, tier: decision.tier, existing };
      if (choice === 'update') {
        result = {
          ...common,
          outcome: 'updated',
          uuid: await updateInPlace(repo, updated, incoming.uuid, impact),
          ...(impact?.preview.status === 'ready' ? { removedControls: impact.preview.diff.removed.length } : {}),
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
  const decisionIds = impact ? [...IDENTITY_DECISION_IDS, 'ADR-0055'] : IDENTITY_DECISION_IDS;
  log.call(logger, 'Artifact identity decision', decisionIds, {
    source: req.source,
    type: req.type,
    decision: decision.kind,
    tier: result.tier,
    outcome: result.outcome,
    matches:
      decision.kind === 'conflict' ? decision.matches.length : decision.kind === 'new' ? 0 : 1,
    uuid: result.uuid,
    ...(req.libraryPath ? { libraryPath: req.libraryPath } : {}),
    ...(impact ? previewCounts(impact.preview) : {}),
  });
  if (req.document !== undefined && result.uuid && identityWroteRecord(result)) {
    result.bsiRules = checkAndStoreBsiRules(repo, result.uuid, req);
  }
  return result;
}

async function checkAndStoreBsiRules(
  repo: ArtifactRepository<OscalArtifact>,
  uuid: string,
  req: IdentityImportRequest<unknown>,
): Promise<BsiRulesOutcome> {
  try {
    const revision = (await repo.get(uuid))?.updatedAt;
    const outcome = await checkBsiRules(req.document, { fromLibrary: req.source === 'library' && isBsiLibraryPath(req.libraryPath ?? '') });
    if (revision && outcome.status === 'checked') await repo.setBsiCheck(uuid, revision, outcome.check);
    return outcome;
  } catch (e) {
    logger.error('BSI rules check could not be stored', BSI_RULES_DECISION_IDS, {
      uuid,
      error: e instanceof Error ? e.message : String(e),
    });
    return { status: 'failed' };
  }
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
    // Same document as `matched` (kept both): share its ids (any scheme, ADR-0046 §2); otherwise
    // mint one from the uuid it arrived with.
    const inherited = matched.flatMap((m) => m.artifact.metadata.documentIds ?? []);
    documentIds =
      inherited.length > 0
        ? mergeDocumentIds([], inherited)
        : [{ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: sourceUuid }];
  }

  const identity: StoredIdentity = {
    ...(sourceUuid !== uuid ? { sourceUuids: [sourceUuid] } : {}),
    ...(req.libraryPath ? { libraryPath: req.libraryPath } : {}),
    ...(req.fileName ? { fileName: req.fileName } : {}),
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
    ...(sourceUuid !== uuid ? { versionUuid: sourceUuid } : {}),
  });
  return uuid;
}

/** The preview is an aid: if it fails, the user is still asked, without one. */
async function previewUpdate(
  type: OscalArtifactType,
  existing: StoredArtifact<OscalArtifact>,
  updated: StoredArtifact<OscalArtifact>,
): Promise<UpdateImpact | undefined> {
  if (!hasUpdatePreview(type)) return undefined;
  try {
    return await computeUpdateImpact(type, existing, updated);
  } catch (e) {
    logger.warn('Update preview failed', ['ADR-0055'], {
      type,
      uuid: existing.uuid,
      error: e instanceof Error ? e.message : String(e),
    });
    return undefined;
  }
}

function previewCounts(preview: UpdatePreview): Record<string, unknown> {
  if (preview.status !== 'ready') return { preview: preview.status };
  const { added, removed, withdrawn, changed } = preview.diff;
  return {
    preview: preview.status,
    added: added.length,
    removed: removed.length,
    withdrawn: withdrawn.length,
    changed: changed.length,
    affectedSsps: preview.ssps.length,
  };
}

/** The record an update in place stores: the incoming content under the existing record uuid;
 * document-ids and source uuids accumulate. */
function updatedRecord(
  req: IdentityImportRequest<unknown>,
  existing: StoredArtifact<OscalArtifact>,
): StoredArtifact<OscalArtifact> & { identity: StoredIdentity } {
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
  const fileName = req.fileName ?? existing.identity?.fileName;
  const identity: StoredIdentity = {
    ...(sourceUuids.length > 0 ? { sourceUuids } : {}),
    ...(libraryPath ? { libraryPath } : {}),
    ...(fileName ? { fileName } : {}),
  };
  const artifact: OscalArtifact = {
    ...incoming,
    uuid: existing.uuid,
    metadata: { ...incoming.metadata, documentIds },
  };
  return { ...existing, artifact, identity };
}

async function updateInPlace(
  repo: ArtifactRepository<OscalArtifact>,
  updated: StoredArtifact<OscalArtifact> & { identity: StoredIdentity },
  versionUuid: string,
  impact: UpdateImpact | undefined,
): Promise<string> {
  await repo.replaceContent(updated.uuid, updated.artifact, updated.identity, versionUuid, impact?.removedControls);
  return updated.uuid;
}
