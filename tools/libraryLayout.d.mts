// Type declarations for tools/libraryLayout.mjs (plain Node ESM, imported by vitest). ADR-0039, ADR-0045.
export interface LibraryTreeFile {
  path: string;
  sha: string;
  size: number;
}

export interface LibraryIndexEntry {
  path: string;
  artifactType: string;
  title: string;
  category: string;
  sha: string;
  size: number;
  language?: string;
  keywords?: string[];
  documentIds?: string[];
  version?: string;
  lastModified?: string;
  uuid?: string;
  documentTitle?: string;
  targetGroups?: string[];
  norms?: string[];
}

/** A document's language and keywords (ADR-0045), document-id identifiers, version and last-modified (ADR-0046); absent values omitted. */
export interface LibraryDocumentMeta {
  language?: string;
  keywords?: string[];
  documentIds?: string[];
  version?: string;
  lastModified?: string;
  uuid?: string;
  documentTitle?: string;
  targetGroups?: string[];
  norms?: string[];
}

export interface LibraryIndex {
  generatedAt: string;
  source: string;
  ref: string;
  commit: string;
  license: string;
  note: string;
  namespaces: { targetObjectCategories: string; threats: string; practices: string };
  schemas: { overlay: string };
  taxonomies: Record<string, string>;
  /** What each of BSI's practices is about, by uuid (ADR-0080); added by the generator. */
  practices?: Record<string, string>;
  entries: LibraryIndexEntry[];
  skipped?: string[];
}

/** Root uuid, own title (ADR-0064), target groups and norms (ADR-0065) of a document. */
export function documentDetailsFromOscal(doc: unknown): { uuid?: string; documentTitle?: string; targetGroups?: string[]; norms?: string[] };
export function documentRemarksFromOscal(doc: unknown): string;
export const OSCAL_LAYERS: string[];
export const NAMESPACE_FILES: { targetObjectCategories: string; threats: string; practices: string };

export function classifyLibraryFile(
  path: string,
): { artifactType: string; resolved: boolean; suffix: string } | null;
export function titleFromPath(path: string, suffix: string): string;
export function referencedCatalogPaths(profilePath: string, profileDoc: unknown): string[];
export function findNamespacePaths(files: { path: string }[]): { targetObjectCategories: string; threats: string; practices: string };
export function findSchemaPaths(files: { path: string }[]): { overlay: string };
export function buildLibraryIndex(input: {
  files: LibraryTreeFile[];
  profiles: Map<string, unknown>;
  documentMeta?: Map<string, LibraryDocumentMeta>;
  source: string;
  ref: string;
  commit: string;
  generatedAt: string;
}): LibraryIndex;
export function documentMetaFromOscal(doc: unknown): LibraryDocumentMeta;
export function encodeRepoPath(path: string): string;
export function libraryCheckTargets(
  index: { entries: { path: string; title: string }[]; namespaces: Record<string, string>; schemas?: Record<string, string>; taxonomies?: Record<string, string> },
  rawBase: string,
): { label: string; path: string; url: string }[];
