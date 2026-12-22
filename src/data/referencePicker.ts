/**
 * What the reference picker offers (ADR-0064 §3): every document of a fitting type, workspace first, then
 * the BSI library documents the workspace does not have; and what its search field finds. Pure.
 * Decision IDs: ADR-0064, ADR-0013.
 */
import { getDocumentKeywords } from '@/models/documentProps';
import { libraryEntryStatus, workspaceTypeOfLibraryKind } from '@/models/publishedVersion';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { StoredArtifact } from './db';
import type { LibraryManifestEntry } from './libraryManifest';
import { candidateFromRecord } from './referenceResolution';

interface PickerItemBase {
  /** Record uuid or library path. */
  key: string;
  title: string;
  type: OscalArtifactType;
  version?: string;
  lastModified?: string;
  /** Lower-case text the search field looks in: titles, root uuids, document-ids, keywords. */
  searchText: string;
}
export type PickerItem = PickerItemBase &
  ({ origin: 'workspace'; record: StoredArtifact } | { origin: 'library'; entry: LibraryManifestEntry });

const textOf = (parts: (string | undefined)[]): string => parts.filter(Boolean).join('\n').toLowerCase();

/** `loaded`: workspace documents that hide their library twin; defaults to `records` (pass all of them
 * when `records` leaves some out, e.g. the referring document itself). */
export function pickerItems(
  records: readonly StoredArtifact[],
  library: readonly LibraryManifestEntry[],
  targetTypes: readonly OscalArtifactType[],
  loaded: readonly StoredArtifact[] = records,
): PickerItem[] {
  const byTitle = (a: PickerItem, b: PickerItem) => a.title.localeCompare(b.title);
  const workspace = records
    .filter((r) => targetTypes.includes(r.type))
    .map((record): PickerItem => {
      const c = candidateFromRecord(record);
      const md = (record.artifact as Partial<OscalArtifact>).metadata;
      return {
        origin: 'workspace',
        record,
        key: record.uuid,
        title: c.title || record.uuid,
        type: record.type,
        version: md?.version,
        lastModified: md?.lastModified,
        searchText: textOf([c.title, ...c.uuids, ...c.documentIds, ...getDocumentKeywords(md?.props)]),
      };
    });
  const recordsByType: Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>> = {};
  for (const r of loaded) (recordsByType[r.type] ??= []).push(r as StoredArtifact<OscalArtifact>);
  const fromLibrary = library.flatMap((entry): PickerItem[] => {
    const type = workspaceTypeOfLibraryKind(entry.artifactType);
    if (!type || !targetTypes.includes(type) || libraryEntryStatus(entry, recordsByType) !== 'none') return [];
    return [
      {
        origin: 'library',
        entry,
        key: entry.path,
        title: entry.title,
        type,
        version: entry.version,
        lastModified: entry.lastModified,
        searchText: textOf([entry.title, entry.documentTitle, entry.uuid, ...(entry.documentIds ?? []), ...(entry.keywords ?? [])]),
      },
    ];
  });
  return [...workspace.sort(byTitle), ...fromLibrary.sort(byTitle)];
}

/** Every word of `query` occurs somewhere in the item; a blank query matches. */
export function matchesPickerQuery(item: Pick<PickerItem, 'searchText'>, query: string): boolean {
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => item.searchText.includes(word));
}
