/**
 * `library-documents.json`: which BSI library documents belong to an environment, by type and document-id (ADR-0081 §5).
 * The type is part of the name because a catalog and the profile it was made from can share a document-id. Types are
 * written as in OSCAL files. Pure. Decision IDs: ADR-0081.
 */
import { OSCAL_WRAPPER_KEYS, type OscalArtifactType } from './oscalBase';

const FORMAT = 'talos-library-documents';
const VERSION = 1;

export interface LibraryDocumentRef {
  type: OscalArtifactType;
  /** For people who read the file, and for messages. */
  title: string;
  documentId?: string;
  /** Path in the library, for the few documents without a document-id. */
  path?: string;
}

const TYPE_OF = new Map(Object.entries(OSCAL_WRAPPER_KEYS).map(([type, key]) => [key as string, type as OscalArtifactType]));
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export function serializeLibraryDocumentList(documents: readonly LibraryDocumentRef[]): string {
  return JSON.stringify(
    { format: FORMAT, version: VERSION, documents: documents.map(({ type, ...rest }) => ({ type: OSCAL_WRAPPER_KEYS[type], ...rest })) },
    null,
    2,
  );
}

/** Throws if it is not such a list. */
export function parseLibraryDocumentList(json: string): LibraryDocumentRef[] {
  const file = JSON.parse(json) as { format?: unknown; version?: unknown; documents?: unknown } | null;
  if (file?.format !== FORMAT || file.version !== VERSION || !Array.isArray(file.documents)) {
    throw new Error(`Not a list of library documents (${FORMAT}, version ${VERSION}).`);
  }
  return file.documents.map((entry: Record<string, unknown> | null) => {
    const type = TYPE_OF.get(String(entry?.type));
    if (!entry || !type || !(text(entry.documentId) || text(entry.path))) throw new Error('An entry names no library document.');
    return {
      type,
      title: text(entry.title) ? entry.title : String(entry.documentId ?? entry.path),
      ...(text(entry.documentId) ? { documentId: entry.documentId } : {}),
      ...(text(entry.path) ? { path: entry.path } : {}),
    };
  });
}
