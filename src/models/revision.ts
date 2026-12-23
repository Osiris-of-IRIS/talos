// OSCAL's own history of a document: `metadata.revisions`, the latest first. TALOS writes an entry when a program's proposal was
// accepted, so that the document itself says where a change came from. Decision IDs: ADR-0092, ADR-0072.
import type { Metadata } from './oscalBase';

/** `remarks` about the version `metadata` has now. Document content, not translated. */
export function withRevision(metadata: Metadata, remarks: string): Metadata {
  const { title, lastModified, version, oscalVersion } = metadata;
  return { ...metadata, revisions: [{ title, ...(lastModified ? { lastModified } : {}), version, oscalVersion, remarks }, ...(metadata.revisions ?? [])] };
}
