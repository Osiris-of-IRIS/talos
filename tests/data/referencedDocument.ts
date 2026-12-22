/**
 * Stores a stand-in for the document a fixture references, so that the reference rule (ADR-0067 §3) is
 * satisfied: it is found by its uuid. For a test that needs the document's content, store that instead.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';

export async function storeReferenced(type: OscalArtifactType, uuid: string): Promise<void> {
  const artifact = {
    uuid,
    metadata: { title: `Referenced ${type}`, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-22T00:00:00Z' },
  } as OscalArtifact;
  await ArtifactRepository.forType(type).create({ uuid, type, origin: 'imported', artifact });
}

/** What `component-definition-minimal.json` names as the source of its controls. */
export const MINIMAL_CDEF_SOURCE = '55555555-5555-4555-8555-555555555555';
