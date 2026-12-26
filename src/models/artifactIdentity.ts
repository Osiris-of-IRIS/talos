/**
 * Artifact identity and versioning (ADR-0043) — pure decisions, no I/O.
 *
 * A document's **identity** is what OSCAL keeps stable across its versions:
 * `metadata.document-ids` (scheme + identifier). Fallbacks, in order: the document `uuid` (as
 * delivered, plus every uuid a stored record was loaded from) and the BSI library `path`. A
 * **version** is `metadata.version` + the `metadata.last-modified` instant.
 *
 * Matching tiers (the first tier with a match decides; records are of one artifact type — BSI gives
 * its Grundschutz++ catalog and profile the same document-id, so types must never be mixed):
 *   1. `document-id`: the incoming document and a record share at least one document-id.
 *   2. `uuid`: a record's own uuid or one of its source uuids equals the incoming uuid.
 *   3. `library-path`: both come from the same BSI library path (adopt only).
 * Document-ids are compared by **identifier only, whatever the scheme** (ADR-0046 §1, PO 2026-12-13).
 * Document-ids are authoritative: when both sides carry them and tier 1 found no shared one, tiers
 * 2/3 do not match (they are different documents). Only ids in the legacy TALOS scheme (written
 * before ADR-0046) never veto. TALOS now writes RFC 9562 ids like BSI, so they veto too (PO Q4).
 *
 * Exposed for the portable-reference resolver of #8 (`sameDocument`, `documentIdKey`).
 * Decision IDs: ADR-0043, ADR-0046, ADR-0062, ADR-0003.
 */
import type { DocumentId, Metadata, OscalArtifact } from './oscalBase';

/**
 * Identity facts TALOS keeps next to a stored record (IndexedDB only, never exported): the uuids
 * the document was loaded with (adopt assigns a new record uuid, an update in place keeps the old
 * one) and the BSI library path it was adopted from.
 */
export interface StoredIdentity {
  sourceUuids?: string[];
  libraryPath?: string;
  /** Name of the uploaded file: other documents of its publisher name it by that (ADR-0112). */
  fileName?: string;
}

/** The part of a stored record identity matching needs (structurally a `StoredArtifact`). */
export interface IdentityRecord<A extends OscalArtifact = OscalArtifact> {
  uuid: string;
  artifact: A;
  identity?: StoredIdentity;
  /** Root uuid of the current version, as exported (ADR-0062). */
  versionUuid?: string;
}

/** Document-id scheme TALOS writes when a document has none: RFC 9562, as BSI uses (ADR-0046 §2). */
export const TALOS_DOCUMENT_ID_SCHEME = 'https://www.ietf.org/rfc/rfc9562';

/** The scheme TALOS wrote before ADR-0046; such ids stay as they are (no migration, PO Q5) and never veto. */
export const LEGACY_TALOS_DOCUMENT_ID_SCHEME = 'https://osiris-of-iris.github.io/talos/ns/document-id';

/** The document-id of a document created in TALOS: it stays the same in every version and differs from the
 * root uuid, which names one version (ADR-0062). */
export function newDocumentId(): DocumentId {
  return { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: globalThis.crypto.randomUUID() };
}

export const IDENTITY_DECISION_IDS = ['ADR-0043', 'ADR-0046'];

export type IdentityTier = 'document-id' | 'uuid' | 'library-path';

/** The identity facts of one document or stored record. */
export interface IdentityFacts {
  documentIds: DocumentId[];
  uuids: string[];
  libraryPath?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeIdentifier(identifier: string): string {
  const id = identifier.trim();
  return UUID_RE.test(id) ? id.toLowerCase() : id;
}

/** Comparison key of a document-id: its identifier (trimmed; uuids lower-cased) — the scheme is ignored (ADR-0046 §1). */
export function documentIdKey(d: DocumentId): string {
  return normalizeIdentifier(d.identifier);
}

export function isLegacyTalosDocumentId(d: DocumentId): boolean {
  return (d.scheme ?? '').trim() === LEGACY_TALOS_DOCUMENT_ID_SCHEME;
}

/** Keys of the ids that can veto a uuid/path match: all but legacy TALOS ones. */
function vetoKeys(f: IdentityFacts): Set<string> {
  return new Set(f.documentIds.filter((d) => !isLegacyTalosDocumentId(d)).map(documentIdKey));
}

/** Identity facts of an incoming (not yet stored) document. */
export function incomingIdentity(artifact: OscalArtifact, libraryPath?: string): IdentityFacts {
  return {
    documentIds: artifact.metadata?.documentIds ?? [],
    uuids: artifact.uuid ? [normalizeIdentifier(artifact.uuid)] : [],
    ...(libraryPath ? { libraryPath } : {}),
  };
}

/** Identity facts of a stored record (its document-ids, its uuid + source uuids, its library path). */
export function storedIdentity(record: IdentityRecord): IdentityFacts {
  const uuids = [record.uuid, record.artifact?.uuid, record.versionUuid, ...(record.identity?.sourceUuids ?? [])]
    .filter((u): u is string => typeof u === 'string' && u.length > 0)
    .map(normalizeIdentifier);
  return {
    documentIds: record.artifact?.metadata?.documentIds ?? [],
    uuids: [...new Set(uuids)],
    ...(record.identity?.libraryPath ? { libraryPath: record.identity.libraryPath } : {}),
  };
}

/** The tier at which two documents are the same document, or null when they are not. */
export function sameDocument(a: IdentityFacts, b: IdentityFacts): IdentityTier | null {
  const aKeys = new Set(a.documentIds.map(documentIdKey));
  if (b.documentIds.some((d) => aKeys.has(documentIdKey(d)))) return 'document-id';
  // Document-ids on both sides, none shared: their publishers say these are different documents.
  if (vetoKeys(a).size > 0 && vetoKeys(b).size > 0) return null;
  if (a.uuids.some((u) => b.uuids.includes(u))) return 'uuid';
  if (a.libraryPath && a.libraryPath === b.libraryPath) return 'library-path';
  return null;
}

const TIER_ORDER: IdentityTier[] = ['document-id', 'uuid', 'library-path'];

export interface IdentityMatch<R> {
  tier: IdentityTier | null;
  matches: R[];
}

/** Records (of the incoming document's type) that are the same document, at the first matching tier. */
export function matchIdentity<R extends IdentityRecord>(
  artifact: OscalArtifact,
  records: readonly R[],
  libraryPath?: string,
): IdentityMatch<R> {
  const incoming = incomingIdentity(artifact, libraryPath);
  const byTier = records.map((r) => ({ r, tier: sameDocument(incoming, storedIdentity(r)) }));
  for (const tier of TIER_ORDER) {
    const matches = byTier.filter((x) => x.tier === tier).map((x) => x.r);
    if (matches.length > 0) return { tier, matches };
  }
  return { tier: null, matches: [] };
}

export interface VersionInfo {
  version?: string;
  lastModified?: string;
}

/**
 * An exact, engine-independent instant: whole seconds (parsed without the fraction, the form every
 * engine supports) + the fraction digits without trailing zeros. BSI writes nanoseconds, which
 * `Date.parse` alone would round to milliseconds (or reject, engine-dependent).
 */
function instant(ts: string | undefined): { seconds: number; fraction: string } | undefined {
  if (!ts) return undefined;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/i.exec(
    ts.trim(),
  );
  if (!m) return undefined;
  const ms = Date.parse(`${m[1]}${m[3]!.toUpperCase()}`);
  if (Number.isNaN(ms)) return undefined;
  return { seconds: ms / 1000, fraction: (m[2] ?? '').replace(/0+$/, '') };
}

function compareInstants(
  a: { seconds: number; fraction: string },
  b: { seconds: number; fraction: string },
): number {
  if (a.seconds !== b.seconds) return a.seconds - b.seconds;
  const width = Math.max(a.fraction.length, b.fraction.length);
  const fa = a.fraction.padEnd(width, '0');
  const fb = b.fraction.padEnd(width, '0');
  return fa < fb ? -1 : fa > fb ? 1 : 0;
}

/** Same version = equal `metadata.version` (trimmed) and the same `last-modified` instant (text when unparseable). */
export function sameVersion(a: VersionInfo, b: VersionInfo): boolean {
  if ((a.version ?? '').trim() !== (b.version ?? '').trim()) return false;
  const ia = instant(a.lastModified);
  const ib = instant(b.lastModified);
  if (ia && ib) return compareInstants(ia, ib) === 0;
  return (a.lastModified ?? '').trim() === (b.lastModified ?? '').trim();
}

/** True when `a` was last modified before `b` (false when either is unknown). */
export function isOlderVersion(a: VersionInfo, b: VersionInfo): boolean {
  const ia = instant(a.lastModified);
  const ib = instant(b.lastModified);
  return Boolean(ia && ib && compareInstants(ia, ib) < 0);
}

export function versionOf(artifact: OscalArtifact): VersionInfo {
  return { version: artifact.metadata?.version, lastModified: artifact.metadata?.lastModified };
}

export type IdentityDecision<R> =
  | { kind: 'new' }
  | { kind: 'same-version'; tier: IdentityTier; existing: R }
  | { kind: 'other-version'; tier: IdentityTier; existing: R; incomingOlder: boolean }
  | { kind: 'conflict'; tier: IdentityTier; matches: R[] };

/**
 * Decide what loading `artifact` means for the stored `records` of its type:
 * - no match → `new`;
 * - a match with the same version → `same-version` (keep it; nothing is written);
 * - exactly one match, another version → `other-version` (ask: update in place / keep both / cancel);
 * - several matches, none the same version → `conflict` (never updated automatically).
 */
export function decideIdentity<R extends IdentityRecord>(
  artifact: OscalArtifact,
  records: readonly R[],
  libraryPath?: string,
): IdentityDecision<R> {
  const { tier, matches } = matchIdentity(artifact, records, libraryPath);
  if (!tier) return { kind: 'new' };
  const incoming = versionOf(artifact);
  const same = matches.find((r) => sameVersion(incoming, versionOf(r.artifact)));
  if (same) return { kind: 'same-version', tier, existing: same };
  if (matches.length === 1) {
    const existing = matches[0]!;
    return {
      kind: 'other-version',
      tier,
      existing,
      incomingOlder: isOlderVersion(incoming, versionOf(existing.artifact)),
    };
  }
  return { kind: 'conflict', tier, matches };
}

/** `artifact` with a TALOS document-id `identifier` when it has no document-id at all (copy; input untouched). */
export function withTalosDocumentId<T extends OscalArtifact>(artifact: T, identifier: string): T {
  if ((artifact.metadata?.documentIds ?? []).length > 0) return artifact;
  const metadata: Metadata = {
    ...artifact.metadata,
    documentIds: [{ scheme: TALOS_DOCUMENT_ID_SCHEME, identifier }],
  };
  return { ...artifact, metadata };
}

/** `first` followed by every entry of `second` not already in it (by `documentIdKey`). */
export function mergeDocumentIds(
  first: readonly DocumentId[],
  second: readonly DocumentId[],
): DocumentId[] {
  const seen = new Set(first.map(documentIdKey));
  const out = [...first];
  for (const d of second) {
    const k = documentIdKey(d);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(d);
    }
  }
  return out;
}

/**
 * For each record that is the same document as at least one other record, the other records
 * (transitively grouped). Records without a twin are absent. O(n²) — workspaces hold tens of
 * artifacts per type.
 */
export function groupByIdentity<R extends IdentityRecord>(records: readonly R[]): Map<string, R[]> {
  const facts = records.map((r) => storedIdentity(r));
  const parent = records.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      if (sameDocument(facts[i]!, facts[j]!)) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, R[]>();
  records.forEach((r, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), r]);
  });
  const out = new Map<string, R[]>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    for (const m of members)
      out.set(
        m.uuid,
        members.filter((o) => o !== m),
      );
  }
  return out;
}
