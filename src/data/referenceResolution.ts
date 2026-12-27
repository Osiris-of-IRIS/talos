/**
 * The shared cross-artifact reference resolver (ADR-0054 §1; PO 2026-12-14). Every reference from
 * one OSCAL document to another — a profile's `imports[].href`, an SSP's `import-profile`, a
 * component-definition's `import-component-definitions`, a `control-implementation.source` —
 * resolves here, against the workspace first and then the bundled BSI library index (offline).
 *
 * What a reference says ("facts"), read from the href and the back-matter resource it names:
 *   document-ids · uuids (a direct `#uuid`, the resource uuid, and document-id identifiers — TALOS's
 *   older form stored the target's record uuid there) · paths (rlinks and the href: a relative link
 *   is resolved against the referring document's library path, a BSI raw URL maps back to its
 *   library path; any link also gives a file name) · the resource title · media-type hints.
 *
 * Tiers, strongest first; the first tier with a match decides (ADR-0064 §1):
 *   1. `choice` — the record the user picked for this reference earlier (workspace only, ADR-0064 §4);
 *   2. `document-id` — a candidate's `metadata.document-ids` (identifier only, ADR-0046 §1);
 *   3. `uuid` — a candidate's record uuid, root uuid or source uuids (ADR-0043);
 *   4. `path` — a candidate's library path equals a link's library path;
 *   5. `file-name` — its file name (library or TALOS export name) equals a link's (`attachment:` too);
 *   6. `title` — the resource title equals the candidate's title (weakest).
 * BSI gives a profile and its resolved catalog the same document-id, so candidates are typed: an
 * rlink media-type (`application/oscal.catalog+json`) narrows a multi-type tie. Exactly one match →
 * `resolved`; several → `ambiguous`, listing them for the user to choose (PO Q3). Nothing matched
 * but an absolute URL → `external` (recorded, not fetched — ADR-0040 §1a). Pure.
 */
import { libraryPathOfUrl } from '@/config';
import type { BackMatter, DocumentId, OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { OSCAL_WRAPPER_KEYS } from '@/models/oscalBase';
import { documentIdKey } from '@/models/artifactIdentity';
import { TALOS_PROP, getTalosProp } from '@/models/talosProps';
import type { StoredArtifact } from './db';
import { defaultFilename } from './fileIo';
import { isAdoptableLibraryEntry, type LibraryManifestEntry } from './libraryManifest';

export const REFERENCE_DECISION_IDS = ['ADR-0067', 'ADR-0043', 'ADR-0046'];

export type ReferenceTier = 'choice' | 'document-id' | 'uuid' | 'path' | 'file-name' | 'title';

/** What the resolver needs to know about one workspace document. */
export interface ReferenceCandidate<T> {
  value: T;
  type: OscalArtifactType;
  documentIds: string[];
  /** The record uuid first (a remembered choice names it), then root and source uuids. */
  uuids: string[];
  libraryPath?: string;
  fileNames: string[];
  title: string;
}

export interface ReferenceSpec {
  /** The reference as written: `#<ref>`, an absolute URL, a relative path, or (where allowed) a bare uuid. */
  href: string | undefined;
  backMatter?: BackMatter;
  /** Library path of the referring document, to resolve relative rlinks (BSI's own profiles). */
  baseLibraryPath?: string;
  /** `control-implementation.source` also accepts a bare uuid (ADR-0024). */
  allowBareRef?: boolean;
}

export interface ReferenceContext<T> {
  /** Allowed target types, in preference order. */
  targetTypes: readonly OscalArtifactType[];
  candidates: readonly ReferenceCandidate<T>[];
  /** The library index entries (`getLibraryManifest().entries`); `[]` to skip the library. */
  library?: readonly LibraryManifestEntry[];
}

export type ReferenceMatch<T> =
  | { kind: 'workspace'; value: T; type: OscalArtifactType; tier: ReferenceTier }
  | { kind: 'library'; entry: LibraryManifestEntry; type: OscalArtifactType; tier: ReferenceTier };

export type ReferenceResolution<T> =
  | { status: 'resolved'; match: ReferenceMatch<T> }
  | { status: 'ambiguous'; tier: ReferenceTier; candidates: ReferenceMatch<T>[] }
  | { status: 'external'; url: string }
  | { status: 'unresolved'; reason: 'empty' | 'no-match' };

/** `scheme:` prefix (RFC 3986) — an absolute URI, as opposed to a fragment or relative path. */
export const ABSOLUTE_URI = /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (s: string): string => {
  const t = s.trim();
  return UUID_RE.test(t) ? t.toLowerCase() : t;
};

const TYPE_BY_WIRE_KEY = Object.fromEntries(
  Object.entries(OSCAL_WRAPPER_KEYS).map(([type, key]) => [key, type as OscalArtifactType]),
) as Record<string, OscalArtifactType>;

/** OSCAL JSON media-type of a model, e.g. `application/oscal.catalog+json` (OSCAL's convention). */
export function oscalMediaType(type: OscalArtifactType): string {
  return `application/oscal.${OSCAL_WRAPPER_KEYS[type]}+json`;
}

function typeOfMediaType(mediaType: string | undefined): OscalArtifactType | undefined {
  const m = /^application\/oscal\.([a-z-]+)\+json$/.exec(mediaType?.trim() ?? '');
  return m ? TYPE_BY_WIRE_KEY[m[1]!] : undefined;
}

function stripQuery(href: string): string {
  return href.replace(/[?#].*$/, '');
}

/** The file name a link points to (decoded), or undefined. */
export function fileNameOf(href: string): string | undefined {
  const path = stripQuery(href.trim());
  // `attachment:<file>` (BSI) is an opaque URI without a slash.
  const last = path.replace(/^attachment:/i, '').split('/').pop();
  if (!last) return undefined;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * The library path a link points to: a raw URL of one of the libraries (segments decoded), or
 * a relative link resolved against the referring document's library path. Undefined otherwise
 * (a foreign URL, a relative link without a base, or one that escapes the library root).
 */
export function libraryPathOf(href: string, baseLibraryPath?: string): string | undefined {
  const h = href.trim();
  if (!h) return undefined;
  if (ABSOLUTE_URI.test(h)) {
    const path = libraryPathOfUrl(h);
    if (path === undefined) return undefined;
    try {
      return stripQuery(path)
        .split('/')
        .map((s) => decodeURIComponent(s))
        .join('/');
    } catch {
      return undefined;
    }
  }
  if (!baseLibraryPath || h.startsWith('/')) return undefined;
  const parts = baseLibraryPath.split('/').slice(0, -1);
  for (const seg of stripQuery(h).split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}

/** Candidate facts of a stored workspace record (`value` defaults to the record itself). */
export function candidateFromRecord<R extends StoredArtifact, T = R>(record: R, value?: T): ReferenceCandidate<T> {
  const a = record.artifact as Partial<OscalArtifact>;
  const libraryPath = record.identity?.libraryPath;
  const fileNames = [defaultFilename(record), defaultFilename(record, { draft: true })];
  if (libraryPath) fileNames.push(fileNameOf(libraryPath)!);
  if (record.identity?.fileName) fileNames.push(record.identity.fileName);
  return {
    value: (value ?? record) as T,
    type: record.type,
    documentIds: (a.metadata?.documentIds ?? []).map(documentIdKey),
    uuids: [record.uuid, a.uuid, record.versionUuid, ...(record.identity?.sourceUuids ?? [])].filter((u): u is string => !!u).map(norm),
    ...(libraryPath ? { libraryPath } : {}),
    fileNames,
    title: a.metadata?.title ?? '',
  };
}

/** A library entry's document-ids, comparable with a candidate's. */
export const libraryDocumentIds = (entry: LibraryManifestEntry): string[] => (entry.documentIds ?? []).map(norm);

interface Facts {
  documentIds: string[];
  uuids: string[];
  paths: string[];
  fileNames: string[];
  urls: string[];
  /** record uuid the user chose for this reference (ADR-0064 §4) */
  choice?: string;
  title?: string;
  typeHints: Set<OscalArtifactType>;
}

function factsOf(spec: ReferenceSpec): Facts | undefined {
  const href = spec.href?.trim() ?? '';
  if (!href) return undefined;
  const facts: Facts = { documentIds: [], uuids: [], paths: [], fileNames: [], urls: [], typeHints: new Set() };
  const addLink = (link: string, mediaType?: string) => {
    if (ABSOLUTE_URI.test(link) && !/^attachment:/i.test(link)) facts.urls.push(link);
    const path = libraryPathOf(link, spec.baseLibraryPath);
    if (path) facts.paths.push(path);
    const name = fileNameOf(link);
    if (name && /\.json$/i.test(name)) facts.fileNames.push(name);
    const hint = typeOfMediaType(mediaType);
    if (hint) facts.typeHints.add(hint);
  };

  if (href.startsWith('#')) {
    const ref = href.slice(1);
    const resource = spec.backMatter?.resources?.find((r) => r.uuid === ref);
    if (resource) {
      const ids = (resource.documentIds ?? []).map((d: DocumentId) => documentIdKey(d));
      facts.documentIds.push(...ids);
      facts.uuids.push(...ids, norm(resource.uuid));
      for (const l of resource.rlinks ?? []) if (l.href) addLink(l.href, l.mediaType);
      const choice = getTalosProp(resource.props, TALOS_PROP.resolvedRecord);
      if (choice) facts.choice = norm(choice);
      if (resource.title?.trim()) facts.title = resource.title.trim();
    } else if (ref) {
      facts.uuids.push(norm(ref));
    }
  } else if (ABSOLUTE_URI.test(href)) {
    addLink(href);
  } else if (spec.allowBareRef && !href.includes('/') && !/\.json$/i.test(href)) {
    facts.uuids.push(norm(href));
  } else {
    addLink(href);
  }
  return facts;
}

type Matcher = (c: { documentIds: string[]; uuids: string[]; libraryPath?: string; fileNames: string[]; title: string; officialTitle?: string }) => boolean;

function tierMatchers(f: Facts): [ReferenceTier, Matcher][] {
  const ids = new Set(f.documentIds);
  const uuids = new Set(f.uuids);
  const paths = new Set(f.paths);
  const names = new Set(f.fileNames);
  return [
    ['choice', (c) => !!f.choice && c.uuids[0] === f.choice],
    ['document-id', (c) => c.documentIds.some((d) => ids.has(d))],
    ['uuid', (c) => c.uuids.some((u) => uuids.has(u))],
    ['path', (c) => !!c.libraryPath && paths.has(c.libraryPath)],
    ['file-name', (c) => c.fileNames.some((n) => names.has(n))],
    ['title', (c) => !!f.title && (c.title.trim() === f.title || c.officialTitle?.trim() === f.title)],
  ];
}

/** Narrow a multi-type tie by the rlinks' media-types (BSI: profile and catalog share a document-id). */
function byTypeHint<C extends { type: OscalArtifactType }>(found: C[], hints: Set<OscalArtifactType>): C[] {
  if (hints.size === 0 || new Set(found.map((c) => c.type)).size < 2) return found;
  const narrowed = found.filter((c) => hints.has(c.type));
  return narrowed.length > 0 ? narrowed : found;
}

/** One match resolves, several are the user's to choose from. */
function settle<T>(tier: ReferenceTier, matches: ReferenceMatch<T>[]): ReferenceResolution<T> {
  return matches.length === 1 ? { status: 'resolved', match: matches[0]! } : { status: 'ambiguous', tier, candidates: matches };
}

export function resolveReference<T>(spec: ReferenceSpec, ctx: ReferenceContext<T>): ReferenceResolution<T> {
  const facts = factsOf(spec);
  if (!facts) return { status: 'unresolved', reason: 'empty' };
  const allowed = new Set(ctx.targetTypes);
  const workspace = ctx.candidates.filter((c) => allowed.has(c.type));
  const library = (ctx.library ?? [])
    .filter(isAdoptableLibraryEntry)
    .map((entry) => ({ entry, type: TYPE_BY_WIRE_KEY[entry.artifactType]! }))
    .filter((l) => l.type && allowed.has(l.type))
    .map((l) => ({
      ...l,
      documentIds: libraryDocumentIds(l.entry),
      uuids: l.entry.uuid ? [norm(l.entry.uuid)] : [],
      libraryPath: l.entry.path,
      fileNames: [fileNameOf(l.entry.path)!],
      title: l.entry.title,
      officialTitle: l.entry.documentTitle,
    }));

  const tiers = tierMatchers(facts);
  for (const [tier, matches] of tiers) {
    const found = byTypeHint(workspace.filter(matches), facts.typeHints);
    if (found.length > 0) return settle(tier, found.map((c) => ({ kind: 'workspace', value: c.value, type: c.type, tier })));
  }
  for (const [tier, matches] of tiers) {
    if (tier === 'choice') continue; // names a workspace record
    const found = byTypeHint(library.filter(matches), facts.typeHints);
    if (found.length > 0) return settle(tier, found.map((l) => ({ kind: 'library', entry: l.entry, type: l.type, tier })));
  }
  if (facts.urls.length > 0) return { status: 'external', url: facts.urls[0]! };
  return { status: 'unresolved', reason: 'no-match' };
}

/** The one of `records` a reference names, if any (all of one type; no library). */
export function findReferenced<R extends StoredArtifact>(spec: ReferenceSpec, records: readonly R[]): R | undefined {
  return resolvedWorkspaceValue(
    resolveReference(spec, {
      targetTypes: [...new Set(records.map((r) => r.type))],
      candidates: records.map((r) => candidateFromRecord(r)),
      library: [],
    }),
  );
}

/** Tiers that name a document for certain; path, file name and title are only evidence. */
export const isCertainTier = (tier: ReferenceTier): boolean =>
  tier === 'choice' || tier === 'document-id' || tier === 'uuid';

/**
 * Like `findReferenced`, but by choice and ids only: for links between assessment documents, where two
 * runs may well share a title (ADR-0064 §5). The exact record wins over other versions of its document.
 */
export function findReferencedById<R extends StoredArtifact>(spec: ReferenceSpec, records: readonly R[]): R | undefined {
  const facts = factsOf(spec);
  const uuids = new Set(facts?.uuids ?? []);
  const exact = records.find((r) => norm(r.uuid) === facts?.choice) ?? records.find((r) => uuids.has(norm(r.uuid)));
  if (exact) return exact;
  const found = resolveReference(spec, {
    targetTypes: [...new Set(records.map((r) => r.type))],
    candidates: records.map((r) => candidateFromRecord(r)),
    library: [],
  });
  const byId = found.status === 'resolved' && isCertainTier(found.match.tier);
  return byId ? resolvedWorkspaceValue(found) : undefined;
}

/** The workspace value a resolution settled on, or undefined (library-only, ambiguous, external, unresolved). */
export function resolvedWorkspaceValue<T>(r: ReferenceResolution<T>): T | undefined {
  return r.status === 'resolved' && r.match.kind === 'workspace' ? r.match.value : undefined;
}
