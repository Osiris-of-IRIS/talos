/**
 * The bundled BSI library index (ADR-0005, ADR-0039): its types, the entries and which kinds TALOS can
 * adopt. No fetching and no storage, so reference resolution can read it without depending on the
 * loader (which imports documents, which resolves references — a cycle; ADR-0055 §6).
 *
 * Decision IDs: ADR-0005, ADR-0039, ADR-0045, ADR-0046, ADR-0055.
 */
import manifestJson from './library-index.json';
import othersJson from './library-others.json';

/**
 * Library categories (ADR-0039 mapping of BSI's layout): resolved/standalone catalogs are
 * Anwenderkataloge, catalogs imported by a BSI profile are Quellkataloge. Unknown future values
 * are tolerated (selectable in the type filter).
 */
export type LibraryCategory =
  | 'Anwenderkatalog'
  | 'Quellkatalog'
  | 'Profil'
  | 'Komponente'
  | 'Mapping'
  | 'Assessment'
  | 'Sonstiges';

/** OSCAL root key of the file, e.g. `catalog`, `profile`, `mapping-collection`. */
export type LibraryArtifactKind = string;

export interface LibraryManifestEntry {
  path: string;
  artifactType: LibraryArtifactKind;
  title: string;
  category: LibraryCategory | string;
  sha: string;
  size: number;
  /** Who publishes it, if not BSI (ADR-0112). */
  publisher?: string;
  /** the document's root uuid when the index was generated (ADR-0064) */
  uuid?: string;
  /** BSI's own title (`metadata.title`), where it differs from `title`, which comes from the file name (ADR-0064) */
  documentTitle?: string;
  /** target groups and norms of the document's scope, one spelling each (ADR-0065) */
  targetGroups?: string[];
  norms?: string[];
  /** PageRank among the library's documents, and how many of them use this one (ADR-0065 §3) */
  rank?: number;
  usedBy?: number;
  /** the document's language prop, if it has one (ADR-0045) */
  language?: string;
  /** the document's keywords, if any (ADR-0045) */
  keywords?: string[];
  /** the document's `document-ids` identifiers, scheme dropped (ADR-0046) */
  documentIds?: string[];
  /** the document's `metadata.version` / `metadata.last-modified` when the index was generated (ADR-0046) */
  version?: string;
  lastModified?: string;
}

export interface LibraryManifest {
  generatedAt: string;
  source: string;
  ref: string;
  /** Upstream commit the index was generated from (informational; content follows `ref`). */
  commit?: string;
  license: string;
  namespaces?: { targetObjectCategories: string; threats: string };
  /** repo path of BSI's rules for OSCAL files (ADR-0061) */
  schemas?: { overlay: string };
  /** document-id of a catalog → repo path of BSI's taxonomy mapping for it (ADR-0070) */
  taxonomies?: Record<string, string>;
  entries: LibraryManifestEntry[];
}

/** BSI's documents first, then those of the other publishers (ADR-0112). */
const manifest: LibraryManifest = { ...(manifestJson as LibraryManifest), entries: [...(manifestJson as LibraryManifest).entries, ...(othersJson.entries as LibraryManifestEntry[])] };

/** The bundled library index (read at startup, ADR-0005). */
export function getLibraryManifest(): LibraryManifest {
  return manifest;
}

export const BSI = 'BSI';
export const publisherOf = (entry: Pick<LibraryManifestEntry, 'publisher'>): string => entry.publisher ?? BSI;
/** Preselected in the publisher filter (ADR-0112). */
export const DEFAULT_LIBRARY_PUBLISHERS: ReadonlySet<string> = new Set([BSI]);

/** Categories preselected in the type filter (PLAT-002: user catalogs, components and mappings, ADR-0065 §1). */
export const DEFAULT_LIBRARY_CATEGORIES: ReadonlySet<string> = new Set(['Anwenderkatalog', 'Komponente', 'Mapping']);

/** OSCAL root keys TALOS can adopt from the library (ADR-0039, ADR-0071). */
const ADOPTABLE_KINDS: ReadonlySet<string> = new Set(['catalog', 'profile', 'component-definition', 'mapping-collection']);

/** True when TALOS can adopt this entry; false for a kind it has no page for. */
export function isAdoptableLibraryEntry(entry: Pick<LibraryManifestEntry, 'artifactType'>): boolean {
  return ADOPTABLE_KINDS.has(entry.artifactType);
}
