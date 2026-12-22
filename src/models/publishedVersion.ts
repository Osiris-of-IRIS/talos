/**
 * Is a newer version of a workspace document published in the BSI library? (ADR-0046) Pure.
 *
 * A record is paired with a library entry **of the same artifact type** (BSI gives its Grundschutz++
 * catalog and profile one document-id) by the ADR-0043 rule: a shared document-id identifier (the
 * scheme is ignored), else the library path the record was adopted from — unless both carry
 * document-ids that differ (they are then different documents). Document-id matches win over
 * path matches. "Published" means the bundled library index (PO Q6: no extra network requests), so
 * it is as fresh as the last index regeneration.
 *
 * Decision IDs: ADR-0046, ADR-0043.
 */
import {
  isOlderVersion,
  sameDocument,
  sameVersion,
  storedIdentity,
  versionOf,
  type IdentityFacts,
  type IdentityRecord,
  type VersionInfo,
} from './artifactIdentity';
import type { OscalArtifactType } from './oscalBase';

/** The part of a library index entry this needs (structurally a `LibraryManifestEntry`). */
export interface PublishedEntryLike {
  path: string;
  artifactType: string;
  documentIds?: string[];
  version?: string;
  lastModified?: string;
}

/**
 * - `current`: the copy is the published version;
 * - `newer`: the library entry was modified after the copy (the only state that is advertised);
 * - `older`: the copy is newer than the bundled index (e.g. uploaded straight from BSI);
 * - `differs`: another version, but the dates cannot be compared.
 */
export type PublishedState = 'current' | 'newer' | 'older' | 'differs';

export interface PublishedVersion<E extends PublishedEntryLike> {
  entry: E;
  state: PublishedState;
}

/** Library `artifactType` (OSCAL wrapper key) of each workspace type that the library offers. */
const LIBRARY_KIND: Partial<Record<OscalArtifactType, string>> = {
  catalog: 'catalog',
  profile: 'profile',
  componentDefinition: 'component-definition',
  mappingCollection: 'mapping-collection',
};

function entryFacts(e: PublishedEntryLike): IdentityFacts {
  return { documentIds: (e.documentIds ?? []).map((identifier) => ({ identifier })), uuids: [], libraryPath: e.path };
}

export function publishedVersionOf<E extends PublishedEntryLike>(
  type: OscalArtifactType,
  record: IdentityRecord,
  entries: readonly E[],
): PublishedVersion<E> | undefined {
  const kind = LIBRARY_KIND[type];
  if (!kind) return undefined;
  const facts = storedIdentity(record);
  let byPath: E | undefined;
  let byId: E | undefined;
  for (const e of entries) {
    if (e.artifactType !== kind) continue;
    const tier = sameDocument(facts, entryFacts(e));
    if (tier === 'document-id') {
      byId = e;
      break;
    }
    if (tier === 'library-path') byPath ??= e;
  }
  const entry = byId ?? byPath;
  if (!entry) return undefined;
  const mine = versionOf(record.artifact);
  const published: VersionInfo = { version: entry.version, lastModified: entry.lastModified };
  const state: PublishedState = sameVersion(mine, published)
    ? 'current'
    : isOlderVersion(mine, published)
      ? 'newer'
      : isOlderVersion(published, mine)
        ? 'older'
        : 'differs';
  return { entry, state };
}

// Making one costs far more than using it, and a list has a date per row.
const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(language: string): Intl.DateTimeFormat {
  const known = dateFormats.get(language);
  if (known) return known;
  const format = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' });
  dateFormats.set(language, format);
  return format;
}

/**
 * An OSCAL timestamp as a date in the UI language (UTC, so everyone sees the publisher's day);
 * the text as written when it does not parse. The fraction is dropped before parsing: BSI writes
 * nanoseconds, which not every engine's `Date.parse` accepts.
 */
export function formatVersionDate(ts: string | undefined, language: string): string {
  if (!ts) return '';
  const ms = Date.parse(ts.trim().replace(/\.\d+(?=Z|[+-]\d{2}:\d{2}$)/i, ''));
  if (Number.isNaN(ms)) return ts;
  return dateFormat(language).format(ms);
}

/** Workspace type of a library `artifactType`, if the workspace can hold it. */
export function workspaceTypeOfLibraryKind(kind: string): OscalArtifactType | undefined {
  return (Object.keys(LIBRARY_KIND) as OscalArtifactType[]).find((t) => LIBRARY_KIND[t] === kind);
}

/**
 * What a library entry is to the workspace (library browser, ADR-0046): `none` — no copy;
 * `newer-than-copy` — every copy is older than the entry; `in-workspace` — a copy is this version,
 * newer, or not comparable.
 */
export function libraryEntryStatus<E extends PublishedEntryLike>(
  entry: E,
  recordsByType: Partial<Record<OscalArtifactType, readonly IdentityRecord[]>>,
): 'none' | 'in-workspace' | 'newer-than-copy' {
  const type = workspaceTypeOfLibraryKind(entry.artifactType);
  if (!type) return 'none';
  const states = (recordsByType[type] ?? [])
    .map((r) => publishedVersionOf(type, r, [entry])?.state)
    .filter((s): s is PublishedState => s !== undefined);
  if (states.length === 0) return 'none';
  return states.every((s) => s === 'newer') ? 'newer-than-copy' : 'in-workspace';
}
