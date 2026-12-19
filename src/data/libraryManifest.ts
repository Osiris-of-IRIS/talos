/**
 * The bundled BSI library index (ADR-0005, ADR-0039): its types, the entries and which kinds TALOS can
 * adopt. No fetching and no storage, so reference resolution can read it without depending on the
 * loader (which imports documents, which resolves references — a cycle; ADR-0055 §6).
 *
 * Decision IDs: ADR-0005, ADR-0039, ADR-0045, ADR-0046, ADR-0055.
 */
import manifestJson from './library-index.json';

/**
 * Library categories (ADR-0039 mapping of BSI's layout): resolved/standalone catalogs are
 * Anwenderkataloge, catalogs imported by a BSI profile are Quellkataloge. Unknown future values
 * are tolerated (shown under the advanced toggle).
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
  entries: LibraryManifestEntry[];
}

/** The bundled library index (read at startup, ADR-0005). */
export function getLibraryManifest(): LibraryManifest {
  return manifestJson as LibraryManifest;
}

/** Categories shown without the advanced toggle (PLAT-002: user catalogs + components). */
export const DEFAULT_LIBRARY_CATEGORIES: ReadonlySet<string> = new Set(['Anwenderkatalog', 'Komponente']);

/** OSCAL root keys TALOS can adopt and edit from the library (ADR-0039). */
const ADOPTABLE_KINDS: ReadonlySet<string> = new Set(['catalog', 'profile', 'component-definition']);

/** True when TALOS can adopt this entry; false for e.g. mapping collections (PO Q11). */
export function isAdoptableLibraryEntry(entry: Pick<LibraryManifestEntry, 'artifactType'>): boolean {
  return ADOPTABLE_KINDS.has(entry.artifactType);
}
