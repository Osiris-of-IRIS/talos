/**
 * The Community Institute Auckland example documents shipped with the app (ADR-0063 §3–§4): six SSPs with their profiles,
 * and plan, results and POA&M for three of them. Built by tools/gen-community-institute-example.mjs; a lazy chunk,
 * no network. Dates are moved so that the example's reference day is the day it is loaded.
 *
 * Identity is the document's own fixed uuid: `merge` adds what is missing and never touches a stored
 * document (edited or not); `replace` resets the example's own documents. Documents of the user are
 * never changed or deleted by either. The SSP groups of the example come along; one that exists stays as it is (ADR-0087), and so do its made-up people (ADR-0100).
 * Decision IDs: ADR-0063, ADR-0042, ADR-0087.
 */
import { addPeople } from './peopleStore';
import { ensureSspGroups } from './sspGroupRepository';
import { TYPE_TO_STORE } from './artifactRepository';
import { artifactsWritten, getDb, type StoredArtifact } from './db';
import { parseOscalDocument } from '@/models/envelope';
import { daysBetween, shiftDocumentDates } from '@/models/documentDates';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';

export interface ExampleDocument {
  type: OscalArtifactType;
  artifact: OscalArtifact;
}

export interface ExampleDocumentsResult {
  added: number;
  /** Already stored and left as they are (merge). */
  kept: number;
  /** Already stored and set back to the example (replace). */
  reset: number;
}

/** @param today `YYYY-MM-DD` the example's dates are relative to. */
export async function loadExampleDocuments(
  today = new Date().toISOString().slice(0, 10),
): Promise<ExampleDocument[]> {
  const { referenceDate, documents } = (await import('@/data/examples/community-institute-documents.json')).default;
  const days = daysBetween(referenceDate, today);
  return documents.map((document) => {
    const { type, artifact } = parseOscalDocument<OscalArtifact>(document);
    return { type, artifact: shiftDocumentDates(artifact, days) };
  });
}

/** All or nothing: one transaction over the stores involved; before it the groups, which do no harm without members. */
export async function storeExampleDocuments(
  documents: readonly ExampleDocument[],
  mode: WorkspaceLoadMode,
): Promise<ExampleDocumentsResult> {
  const result: ExampleDocumentsResult = { added: 0, kept: 0, reset: 0 };
  const { groups, people } = (await import('@/data/examples/community-institute-documents.json')).default;
  await ensureSspGroups(groups);
  await addPeople(people);
  const db = await getDb();
  const tx = db.transaction([...new Set(documents.map((d) => TYPE_TO_STORE[d.type]))], 'readwrite');
  const now = new Date().toISOString();
  await Promise.all([
    ...documents.map(async ({ type, artifact }) => {
      const store = tx.objectStore(TYPE_TO_STORE[type]);
      const existing = await store.getKey(artifact.uuid);
      if (existing !== undefined && mode === 'merge') {
        result.kept++;
        return;
      }
      if (existing === undefined) result.added++;
      else result.reset++;
      const record: StoredArtifact = {
        uuid: artifact.uuid,
        type,
        origin: 'user',
        createdAt: now,
        updatedAt: now,
        artifact,
      };
      await store.put(record);
    }),
    tx.done,
  ]);
  artifactsWritten();
  return result;
}
