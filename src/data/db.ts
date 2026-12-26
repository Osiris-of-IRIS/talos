/**
 * IndexedDB schema and connection. Decision IDs: ADR-0004.
 *
 * One object store per artifact type plus supporting stores. Working artifacts are keyed by
 * `uuid`; the library cache by `path`; unresolved references by a surrogate `id`; settings by a
 * fixed key. Schema changes bump DB_VERSION and add an upgrade branch.
 */
import type { Control } from '@/models/control';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { OscalArtifactType } from '@/models/oscalBase';
import type { Asset, AssetType } from '@/models/asset';
import type { BusinessProcess, InformationRating } from '@/models/businessProcess';
import type { SspGroup } from '@/models/sspGroup';
import type { StoredIdentity } from '@/models/artifactIdentity';
import type { BsiCheck } from '@/models/bsiFindings';
import { logger } from '@/shared/logger';
import { getDatabaseUpdate, setDatabaseUpdate, type DatabaseUpdate } from './databaseUpdate';

export type { StoredIdentity };

export const DB_NAME = 'talos';
export const DB_VERSION = 8;

export type ArtifactStore =
  | 'catalogs'
  | 'profiles'
  | 'componentDefinitions'
  | 'ssps'
  | 'assessmentPlans'
  | 'assessmentResults'
  | 'poams'
  | 'mappingCollections';

export const ARTIFACT_STORES: ArtifactStore[] = [
  'catalogs',
  'profiles',
  'componentDefinitions',
  'ssps',
  'assessmentPlans',
  'assessmentResults',
  'poams',
  'mappingCollections',
];

/** Where a stored artifact came from — drives read-only treatment and provenance badges. */
export type Origin = 'user' | 'imported' | 'library';

export interface StoredArtifact<T = unknown> {
  uuid: string;
  type: OscalArtifactType;
  origin: Origin;
  createdAt: string;
  updatedAt: string;
  artifact: T;
  /** Identity facts beyond the OSCAL content (source uuids, BSI library path) — ADR-0043. Absent on
   * records stored before ADR-0043 and on artifacts created in TALOS. No DB_VERSION bump: optional. */
  identity?: StoredIdentity;
  /** Catalogs and profiles: controls earlier versions had and updates in place dropped, with their
   * last known content (ADR-0055 §4). Never exported. Optional, so no DB_VERSION bump. */
  removedControls?: Control[];
  /** The document's root uuid in exports: it names one version, so every change in TALOS sets a new one
   * and an import brings its own (ADR-0062). `uuid` and `artifact.uuid` are the record's key and never
   * change. Absent = `artifact.uuid`. Optional, so no DB_VERSION bump. */
  versionUuid?: string;
  /** BSI's rules checked against the file as it was imported (ADR-0061). Never exported. Optional, so no
   * DB_VERSION bump. */
  bsiCheck?: BsiCheck;
}

export interface LibraryCacheEntry {
  path: string;
  sha: string;
  artifactType: OscalArtifactType | 'catalog';
  title: string;
  fetchedAt: string;
  document: unknown;
}

export interface UnresolvedReference {
  id: string;
  refKind: string;
  href: string;
  sourceUuid: string;
  sourceStore: ArtifactStore;
  createdAt: string;
}

/**
 * The rows of the `settings` store. `notified`: what the user has been told (ADR-0090, src/data/notificationLog.ts).
 * `automation`: what programs may read and what they proposed (ADR-0092, src/features/automation/store.ts).
 * `people`: people and their roles (ADR-0100, src/data/peopleStore.ts).
 * `app`: the user settings record (ADR-0041), stored as the
 * versioned `UserSettings` object (src/models/userSettings.ts) plus the fixed key. Typed loosely on
 * purpose — a stored row may be an older version (v0 = the pre-ADR-0041 flat record with
 * `creatorName`/`creatorEmail`/`creatorUuid`) and is always validated + migrated on load by
 * src/data/userSettingsStore.ts; nothing else reads that row.
 */
export type StoredSettingsRecord = { key: 'app' | 'notified' | 'automation' | 'people' } & Record<string, unknown>;

/** Cached copy of the BSI target-object-category namespace CSV (ADR-0026). Not sha-pinned like
 * the library (no manifest for it) — refreshed on every successful fetch, served stale on failure. */
export interface TargetObjectCategoryCacheEntry {
  key: 'target-object-categories';
  fetchedAt: string;
  rows: unknown;
}

/** Cached copy of the BSI `basethreats.csv` elementary-threats namespace (ADR-0035). Same
 * not-sha-pinned, refresh-on-success/serve-stale-on-failure treatment as the target-object-category
 * cache above. */
export interface ThreatCatalogCacheEntry {
  key: 'threat-catalog';
  fetchedAt: string;
  rows: unknown;
}

interface TalosDB extends DBSchema {
  catalogs: { key: string; value: StoredArtifact };
  profiles: { key: string; value: StoredArtifact };
  componentDefinitions: { key: string; value: StoredArtifact };
  ssps: { key: string; value: StoredArtifact };
  assessmentPlans: { key: string; value: StoredArtifact };
  assessmentResults: { key: string; value: StoredArtifact };
  poams: { key: string; value: StoredArtifact };
  mappingCollections: { key: string; value: StoredArtifact };
  libraryCache: { key: string; value: LibraryCacheEntry };
  unresolvedReferences: {
    key: string;
    value: UnresolvedReference;
    indexes: { bySource: string };
  };
  settings: { key: string; value: StoredSettingsRecord };
  /** SSP-bootstrap input data (ADR-0026) — not an OSCAL artifact type. */
  assets: { key: string; value: Asset };
  assetTypes: { key: string; value: AssetType };
  targetObjectCategoryCache: { key: string; value: TargetObjectCategoryCacheEntry };
  threatCatalogCache: { key: string; value: ThreatCatalogCacheEntry };
  /** SSP organizational groups (T-512, ADR-0037) — not an OSCAL artifact type. */
  sspGroups: { key: string; value: SspGroup };
  /** Business processes, and the impact of information types (ADR-0110) — no OSCAL artifact types. */
  businessProcesses: { key: string; value: BusinessProcess };
  informationRatings: { key: string; value: InformationRating };
}

let dbPromise: Promise<IDBPDatabase<TalosDB>> | null = null;
/** Bumped whenever the cached connection is dropped, so caches over IndexedDB content (e.g. the
 * user-settings store) can tell that they belong to an earlier database. */
let dbGeneration = 0;

export function getDbGeneration(): number {
  return dbGeneration;
}

let artifactWrites = 0;

/** Call after every write to an artifact store, so caches over the workspace are read again. */
export function artifactsWritten(): void {
  artifactWrites++;
  workspaceListeners.forEach((listener) => listener());
}

const workspaceListeners = new Set<() => void>();
/** Hears of every write to the artifact stores in this tab; returns how to stop. */
export function subscribeWorkspace(listener: () => void): () => void {
  workspaceListeners.add(listener);
  return () => void workspaceListeners.delete(listener);
}

/** Changes with every write to the artifact stores in this tab, and with the database. */
export function workspaceRevision(): string {
  return `${dbGeneration}.${artifactWrites}`;
}

function reportUpdate(state: DatabaseUpdate, currentVersion: number, neededVersion?: number): void {
  setDatabaseUpdate(state);
  logger.warn('Database update: another tab runs a different release', ['ADR-0004'], { state, currentVersion, neededVersion });
}

export function getDb(): Promise<IDBPDatabase<TalosDB>> {
  if (!dbPromise) {
    const opening = openDB<TalosDB>(DB_NAME, DB_VERSION, {
      blocked(currentVersion) {
        reportUpdate('waiting', currentVersion, DB_VERSION);
      },
      // The connection stays open, so that this tab can still save. Null: the database is being deleted.
      blocking(currentVersion, blockedVersion) {
        if (blockedVersion !== null) reportUpdate('outdated', currentVersion, blockedVersion);
      },
      upgrade(db, oldVersion) {
        // v3->v4 (ADR-0031): Asset.uuid renamed to Asset.assetId (it was never a real uuid — see
        // the model doc comment) — the store's keyPath must follow. No migration of existing rows:
        // assets are re-uploadable bootstrap input data, not user-authored artifacts, so dropping
        // and recreating is simplest; a re-upload (CSV trio or the new JSON alternative) restores
        // the workspace exactly as it was.
        if (oldVersion > 0 && oldVersion < 4 && db.objectStoreNames.contains('assets')) {
          db.deleteObjectStore('assets');
        }
        for (const store of ARTIFACT_STORES) {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store, { keyPath: 'uuid' });
          }
        }
        if (!db.objectStoreNames.contains('libraryCache')) {
          db.createObjectStore('libraryCache', { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains('unresolvedReferences')) {
          const refs = db.createObjectStore('unresolvedReferences', { keyPath: 'id' });
          refs.createIndex('bySource', 'sourceUuid');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('assets')) {
          db.createObjectStore('assets', { keyPath: 'assetId' });
        }
        if (!db.objectStoreNames.contains('assetTypes')) {
          db.createObjectStore('assetTypes', { keyPath: 'uuid' });
        }
        if (!db.objectStoreNames.contains('targetObjectCategoryCache')) {
          db.createObjectStore('targetObjectCategoryCache', { keyPath: 'key' });
        }
        // v4->v5 (ADR-0035): new threat-catalog cache store — additive only, no migration.
        if (!db.objectStoreNames.contains('threatCatalogCache')) {
          db.createObjectStore('threatCatalogCache', { keyPath: 'key' });
        }
        // v5->v6 (ADR-0037): new SSP-groups store — additive only, no migration.
        if (!db.objectStoreNames.contains('sspGroups')) {
          db.createObjectStore('sspGroups', { keyPath: 'uuid' });
        }
        // v7->v8 (ADR-0110): processes and information types — additive only, no migration.
        if (!db.objectStoreNames.contains('businessProcesses')) {
          db.createObjectStore('businessProcesses', { keyPath: 'uuid' });
        }
        if (!db.objectStoreNames.contains('informationRatings')) {
          db.createObjectStore('informationRatings', { keyPath: 'key' });
        }
      },
    });
    dbPromise = opening;
    opening.then(
      () => {
        if (getDatabaseUpdate() === 'waiting') setDatabaseUpdate('none');
      },
      (error: unknown) => {
        // Not kept, so that the next access tries again.
        if (dbPromise === opening) dbPromise = null;
        if ((error as { name?: string } | null)?.name === 'VersionError') reportUpdate('outdated', DB_VERSION);
      },
    );
  }
  return dbPromise;
}

/** Test/reset hook: drop the cached connection so a fresh open runs the upgrade. */
export function _resetDbForTests(): void {
  dbPromise = null;
  setDatabaseUpdate('none');
  dbGeneration++;
}
