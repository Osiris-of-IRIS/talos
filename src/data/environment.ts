/**
 * A whole environment as one zip (ADR-0081 §6): assets, processes, people, SSP groups and OSCAL documents, and by name the BSI library
 * documents nobody edited. Loading adds what is missing and never changes what is there; the caller then loads the
 * library documents (`loadLibraryDocuments`). User settings are not part of it: they have their own file (ADR-0041).
 * Loaded on demand. Decision IDs: ADR-0081, ADR-0004, ADR-0042, ADR-0043, ADR-0054, ADR-0100, ADR-0110.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { parseAssetWorkspaceJson, serializeAssetWorkspaceJson, type AssetWorkspace } from '@/models/asset';
import { mergeAssetWorkspace } from '@/models/assetWorkspaceMerge';
import { parseLibraryDocumentList, serializeLibraryDocumentList, type LibraryDocumentRef } from '@/models/libraryDocumentList';
import { OSCAL_WRAPPER_KEYS, type OscalArtifactType } from '@/models/oscalBase';
import { parseProcessData, type ProcessData } from '@/models/businessProcess';
import { NO_PEOPLE, parseDirectory, type Directory } from '@/models/people';
import { addProcessData, loadProcessData } from './processStore';
import { addPeople, loadPeople } from './peopleStore';
import type { SspGroup } from '@/models/sspGroup';
import { logger } from '@/shared/logger';
import { ArtifactRepository } from './artifactRepository';
import { replaceAssetLists } from './assetLists';
import { getDb } from './db';
import { defaultFilename, parseOscalUpload, serializeArtifact } from './fileIo';
import { importWithIdentity } from './identityImport';
import { isUnchangedLibraryRecord, libraryDocumentRef } from './libraryDocuments';
import { getLibraryManifest } from './libraryManifest';
import { toPortableRecords } from './portableExport';
import { getAllSspGroups } from './sspGroupRepository';

const FORMAT = 'talos-environment';
const VERSION = 1;
const FILES = { about: 'environment.json', library: 'library-documents.json', assets: 'asset-workspace.json', groups: 'ssp-groups.json', people: 'people.json', processes: 'processes.json' };
const DOCUMENTS = 'documents/';
/** What a zip may unpack to: a crafted one of a few KB could otherwise fill the memory. */
const MAX_UNPACKED_BYTES = 500_000_000;

export type EnvironmentFileProblem = 'not-a-zip' | 'not-an-environment' | 'newer-version' | 'too-large';

export class EnvironmentFileError extends Error {
  constructor(readonly code: EnvironmentFileProblem) {
    super(`Environment file refused: ${code}`);
    this.name = 'EnvironmentFileError';
  }
}

export interface Environment {
  assets: AssetWorkspace;
  groups: SspGroup[];
  /** Absent in files from before v0.56.0. */
  people: Directory;
  /** Absent in files from before v0.65.0. */
  processes: ProcessData;
  library: LibraryDocumentRef[];
  /** OSCAL files as they are in the zip. */
  documents: { name: string; text: string }[];
}

export async function buildEnvironmentZip(): Promise<{ bytes: Uint8Array<ArrayBuffer>; counts: { documents: number; library: number; assets: number } }> {
  const start = performance.now();
  const db = await getDb();
  const [assets, assetTypes, groups, people, processes, ...stored] = await Promise.all([
    db.getAll('assets'),
    db.getAll('assetTypes'),
    getAllSspGroups(),
    loadPeople(),
    loadProcessData(),
    ...(Object.keys(OSCAL_WRAPPER_KEYS) as OscalArtifactType[]).map((type) => ArtifactRepository.forType(type).getAll()),
  ]);
  const entries = new Map(getLibraryManifest().entries.map((e) => [e.path, e]));
  const library: LibraryDocumentRef[] = [];
  const own = stored.flat().filter((record) => {
    const entry = isUnchangedLibraryRecord(record) ? entries.get(record.identity!.libraryPath!) : undefined;
    if (entry) library.push(libraryDocumentRef(record.type, entry));
    return !entry;
  });
  const files: Record<string, Uint8Array> = {
    [FILES.about]: strToU8(JSON.stringify({ format: FORMAT, version: VERSION, createdAt: new Date().toISOString() }, null, 2)),
    [FILES.library]: strToU8(serializeLibraryDocumentList(library)),
    [FILES.assets]: strToU8(serializeAssetWorkspaceJson(assetTypes, assets)),
    [FILES.groups]: strToU8(JSON.stringify(groups, null, 2)),
    [FILES.people]: strToU8(JSON.stringify(people, null, 2)),
    [FILES.processes]: strToU8(JSON.stringify(processes, null, 2)),
  };
  for (const record of await toPortableRecords(own)) files[`${DOCUMENTS}${defaultFilename(record)}`] = strToU8(serializeArtifact(record));
  const bytes = zipSync(files, { level: 6 });
  const counts = { documents: own.length, library: library.length, assets: assets.length };
  logger.info('Environment saved', ['ADR-0081'], { ...counts, bytes: bytes.length, durationMs: Math.round(performance.now() - start) });
  return { bytes, counts };
}

function aboutOf(text = 'null'): { format?: unknown; version?: unknown } | null {
  try {
    return JSON.parse(text) as ReturnType<typeof aboutOf>;
  } catch {
    return null;
  }
}

/** Throws an `EnvironmentFileError` for a file that is no environment. Single documents are read when they are stored. */
export function readEnvironmentZip(bytes: Uint8Array, maxBytes = MAX_UNPACKED_BYTES): Environment {
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        const wanted = name.endsWith('.json');
        if (wanted) size += originalSize;
        if (size > maxBytes) throw new EnvironmentFileError('too-large');
        return wanted;
      },
    });
  } catch (error) {
    throw error instanceof EnvironmentFileError ? error : new EnvironmentFileError('not-a-zip');
  }
  const textOf = (name: string) => (files[name] ? strFromU8(files[name]) : undefined);
  const about = aboutOf(textOf(FILES.about));
  if (about?.format !== FORMAT || typeof about.version !== 'number') throw new EnvironmentFileError('not-an-environment');
  if (about.version > VERSION) throw new EnvironmentFileError('newer-version');
  try {
    const groups = JSON.parse(textOf(FILES.groups) ?? '[]') as SspGroup[];
    if (!Array.isArray(groups) || groups.some((g) => typeof g?.uuid !== 'string' || typeof g.title !== 'string')) throw new Error('Not a list of SSP groups.');
    return {
      assets: parseAssetWorkspaceJson(textOf(FILES.assets) ?? '{"assetTypes":[],"assets":[]}'),
      groups,
      people: files[FILES.people] ? parseDirectory(textOf(FILES.people)!) : NO_PEOPLE,
      processes: files[FILES.processes] ? parseProcessData(textOf(FILES.processes)!) : { processes: [], ratings: [] },
      library: files[FILES.library] ? parseLibraryDocumentList(textOf(FILES.library)!) : [],
      documents: Object.keys(files)
        .filter((name) => name.startsWith(DOCUMENTS))
        .map((name) => ({ name: name.slice(DOCUMENTS.length), text: textOf(name)! })),
    };
  } catch {
    throw new EnvironmentFileError('not-an-environment');
  }
}

export interface EnvironmentStored {
  /** Documents that are new, and ones the workspace had. */
  added: number;
  kept: number;
  /** Files that could not be read. */
  failed: string[];
  /** New assets and SSP groups. */
  assets: number;
  groups: number;
}

export async function storeEnvironment(environment: Environment): Promise<EnvironmentStored> {
  const start = performance.now();
  const db = await getDb();
  const [assets, assetTypes, groups] = await Promise.all([db.getAll('assets'), db.getAll('assetTypes'), db.getAll('sspGroups')]);
  const merged = mergeAssetWorkspace({ assets, assetTypes }, environment.assets, 'merge');
  await replaceAssetLists(db, merged.workspace.assetTypes, merged.workspace.assets);
  const known = new Set(groups.map((g) => g.uuid));
  const newGroups = environment.groups.filter((g) => !known.has(g.uuid));
  await Promise.all(newGroups.map((g) => db.put('sspGroups', g)));
  await addPeople(environment.people);
  await addProcessData(environment.processes);

  const result: EnvironmentStored = { added: 0, kept: 0, failed: [], assets: merged.assets.added, groups: newGroups.length };
  for (const { name, text } of environment.documents) {
    try {
      const { type, record, document } = parseOscalUpload(text, 'user');
      // Without a resolver another version of a document stays as it is.
      const { outcome } = await importWithIdentity({ type, artifact: record.artifact, origin: 'user', source: 'upload', document });
      if (outcome === 'new') result.added++;
      else result.kept++;
    } catch (error) {
      result.failed.push(name);
      logger.error('Document of an environment could not be loaded', ['ADR-0081'], { error: error instanceof Error ? error.message : String(error) });
    }
  }
  logger.info('Environment loaded', ['ADR-0081'], { ...result, failed: result.failed.length, durationMs: Math.round(performance.now() - start) });
  return result;
}
