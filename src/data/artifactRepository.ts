/**
 * Generic CRUD repository over the per-type artifact object stores. Views never touch
 * IndexedDB directly — they go through a repository. Decision IDs: ADR-0004.
 */
import { withRevision } from '@/models/revision';
import type { BsiCheck } from '@/models/bsiFindings';
import type { Control } from '@/models/control';
import {
  artifactsWritten,
  getDb,
  type ArtifactStore,
  type Origin,
  type StoredArtifact,
  type StoredIdentity,
} from './db';
import { nextVersion } from '@/models/documentVersion';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { nowTimestamp } from '@/models/timestamps';

/** Maps an OSCAL artifact type to its object store. */
export const TYPE_TO_STORE: Record<OscalArtifactType, ArtifactStore> = {
  catalog: 'catalogs',
  profile: 'profiles',
  componentDefinition: 'componentDefinitions',
  systemSecurityPlan: 'ssps',
  assessmentPlan: 'assessmentPlans',
  assessmentResults: 'assessmentResults',
  planOfActionAndMilestones: 'poams',
  mappingCollection: 'mappingCollections',
};

export interface CreateArtifactInput<T> {
  uuid: string;
  type: OscalArtifactType;
  origin: Origin;
  artifact: T;
  /** Identity facts beyond the OSCAL content (ADR-0043); omitted when there are none. */
  identity?: StoredIdentity;
  /** The root uuid the document came with, when it is not the record's (ADR-0062). */
  versionUuid?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** A copy of `artifact` with a new `last-modified` and the version its strategy asks for (ADR-0072). */
function revised<T>(type: OscalArtifactType, artifact: T, previous: T, note?: string): T {
  const next = artifact as unknown as OscalArtifact;
  const now = nowTimestamp();
  const version = nextVersion(type, next, previous as unknown as OscalArtifact, now);
  const metadata = { ...next.metadata, lastModified: now, version };
  return { ...next, metadata: note ? withRevision(metadata, note) : metadata } as unknown as T;
}

export class ArtifactRepository<T = unknown> {
  constructor(private readonly store: ArtifactStore) {}

  static forType<T = unknown>(type: OscalArtifactType): ArtifactRepository<T> {
    return new ArtifactRepository<T>(TYPE_TO_STORE[type]);
  }

  async getAll(): Promise<StoredArtifact<T>[]> {
    const db = await getDb();
    return (await db.getAll(this.store)) as StoredArtifact<T>[];
  }

  async get(uuid: string): Promise<StoredArtifact<T> | undefined> {
    const db = await getDb();
    return (await db.get(this.store, uuid)) as StoredArtifact<T> | undefined;
  }

  async count(): Promise<number> {
    const db = await getDb();
    return db.count(this.store);
  }

  /** Insert a new record, stamping createdAt/updatedAt. Rejects if the uuid already exists. */
  async create(input: CreateArtifactInput<T>): Promise<StoredArtifact<T>> {
    const db = await getDb();
    const existing = await db.get(this.store, input.uuid);
    if (existing) {
      throw new Error(`Artifact ${input.uuid} already exists in ${this.store}.`);
    }
    const ts = nowIso();
    const record: StoredArtifact<T> = {
      uuid: input.uuid,
      type: input.type,
      origin: input.origin,
      createdAt: ts,
      updatedAt: ts,
      artifact: input.artifact,
      ...(input.identity ? { identity: input.identity } : {}),
      ...(input.versionUuid ? { versionUuid: input.versionUuid } : {}),
    };
    await db.put(this.store, record as StoredArtifact);
    artifactsWritten();
    return record;
  }

  /**
   * Replace a record's content and identity facts in place (ADR-0043 "update in place"): uuid,
   * origin and createdAt stay, so every reference to the record keeps resolving. `removedControls`
   * is the record's new list of dropped controls (ADR-0055); omitted = unchanged. `versionUuid` is the
   * root uuid the new version came with (ADR-0062).
   */
  async replaceContent(
    uuid: string,
    artifact: T,
    identity: StoredIdentity,
    versionUuid: string,
    removedControls?: Control[],
  ): Promise<StoredArtifact<T>> {
    const db = await getDb();
    const existing = (await db.get(this.store, uuid)) as StoredArtifact<T> | undefined;
    if (!existing) {
      throw new Error(`Artifact ${uuid} not found in ${this.store}.`);
    }
    const record: StoredArtifact<T> = { ...existing, artifact, identity, versionUuid, updatedAt: nowIso() };
    // The findings describe the file that was replaced (ADR-0061).
    delete record.bsiCheck;
    if (removedControls) record.removedControls = removedControls;
    await db.put(this.store, record as StoredArtifact);
    artifactsWritten();
    return record;
  }

  /** Save a change made in TALOS: a new version of the document, so it gets a new root uuid for its
   * exports (ADR-0062), a new `last-modified` and the version its strategy asks for (ADR-0072); callers set
   * none of them. `removedControls` as above. `note`: written into the document's history (ADR-0092). */
  async update(uuid: string, artifact: T, removedControls?: Control[], note?: string): Promise<StoredArtifact<T>> {
    const db = await getDb();
    const existing = (await db.get(this.store, uuid)) as StoredArtifact<T> | undefined;
    if (!existing) {
      throw new Error(`Artifact ${uuid} not found in ${this.store}.`);
    }
    const versionUuid = globalThis.crypto.randomUUID();
    const record: StoredArtifact<T> = {
      ...existing,
      artifact: revised(existing.type, artifact, existing.artifact, note),
      versionUuid,
      updatedAt: nowIso(),
    };
    if (removedControls) record.removedControls = removedControls;
    await db.put(this.store, record as StoredArtifact);
    artifactsWritten();
    return record;
  }

  /**
   * Keep the result of the BSI rules check (ADR-0061). Not a new revision: `updatedAt` stays. Does
   * nothing when the record is gone or was replaced since (`revision` = its `updatedAt` at import).
   */
  async setBsiCheck(uuid: string, revision: string, bsiCheck: BsiCheck): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(this.store, 'readwrite');
    const existing = await tx.store.get(uuid);
    if (existing && existing.updatedAt === revision) await tx.store.put({ ...existing, bsiCheck });
    await tx.done;
  }

  /** Insert-or-replace (used by import). Preserves createdAt when replacing. */
  async put(record: StoredArtifact<T>): Promise<void> {
    const db = await getDb();
    const existing = (await db.get(this.store, record.uuid)) as StoredArtifact<T> | undefined;
    const toStore: StoredArtifact<T> = {
      ...record,
      createdAt: existing?.createdAt ?? record.createdAt,
      updatedAt: nowIso(),
    };
    await db.put(this.store, toStore as StoredArtifact);
    artifactsWritten();
  }

  async delete(uuid: string): Promise<void> {
    const db = await getDb();
    await db.delete(this.store, uuid);
    artifactsWritten();
  }
}
