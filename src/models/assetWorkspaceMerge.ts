/**
 * Replace / merge an incoming asset workspace (today: the shipped example, ADR-0042) into the
 * current one. Pure — the store persists the result in one IndexedDB transaction.
 *
 * Identity: assets by `assetId`, asset types by `uuid` (the keys of their IndexedDB stores), so
 * no mode can ever produce a duplicate.
 * - `merge`: add every incoming entry whose id is not in the workspace yet; an entry the user
 *   already has is kept exactly as it is, even when it differs from the incoming one (counted as
 *   `keptUserEdits`). Loading the same data twice is therefore a no-op.
 * - `replace`: the workspace becomes exactly the incoming one; user entries with an incoming id
 *   are overwritten (`updated` when they differed), all others are dropped (`removed`).
 *
 * Decision IDs: ADR-0042 (references ADR-0026, ADR-0031).
 */
import type { Asset, AssetType, AssetWorkspace } from './asset';

export type WorkspaceLoadMode = 'merge' | 'replace';

export interface WorkspaceLoadCounts {
  /** id was not in the workspace; now present with the incoming value. */
  added: number;
  /** id was present with a different value; overwritten with the incoming value (replace only). */
  updated: number;
  /** id was present; the workspace entry was left as it is (identical, or a kept user edit). */
  skipped: number;
  /** id was present but is not in the incoming data; dropped (replace only). */
  removed: number;
  /** subset of `skipped`: the kept workspace entry differs from the incoming one (merge only). */
  keptUserEdits: number;
}

export interface WorkspaceMergeResult {
  workspace: AssetWorkspace;
  assets: WorkspaceLoadCounts;
  assetTypes: WorkspaceLoadCounts;
}

/**
 * Comparable form of an asset / asset-type record: fields that are `undefined` or `''` are
 * dropped, because the CSV parser writes absent optional columns as `undefined` while the JSON
 * format simply omits them — both mean "not set".
 */
export function normalizeAssetRecord(record: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    const value = (record as Record<string, unknown>)[key];
    if (value !== undefined && value !== '') out[key] = value;
  }
  return out;
}

/** True when both records carry the same set fields with the same values (key order ignored). */
export function sameAssetRecord(a: Asset | AssetType, b: Asset | AssetType): boolean {
  const na = normalizeAssetRecord(a);
  const nb = normalizeAssetRecord(b);
  const keys = Object.keys(na);
  if (keys.length !== Object.keys(nb).length) return false;
  return keys.every((k) => k in nb && na[k] === nb[k]);
}

function emptyCounts(): WorkspaceLoadCounts {
  return { added: 0, updated: 0, skipped: 0, removed: 0, keptUserEdits: 0 };
}

/** Incoming entries by id, first occurrence wins (a malformed file can't create a duplicate). */
function firstById<T>(items: readonly T[], idOf: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const id = idOf(item);
    if (!map.has(id)) map.set(id, item);
  }
  return map;
}

function mergeEntities<T extends Asset | AssetType>(
  current: readonly T[],
  incoming: readonly T[],
  idOf: (item: T) => string,
  mode: WorkspaceLoadMode,
): { items: T[]; counts: WorkspaceLoadCounts } {
  const counts = emptyCounts();
  const currentById = new Map(current.map((item) => [idOf(item), item]));
  const incomingById = firstById(incoming, idOf);

  if (mode === 'replace') {
    for (const [id, item] of incomingById) {
      const existing = currentById.get(id);
      if (!existing) counts.added++;
      else if (sameAssetRecord(existing, item)) counts.skipped++;
      else counts.updated++;
    }
    for (const id of currentById.keys()) {
      if (!incomingById.has(id)) counts.removed++;
    }
    return { items: [...incomingById.values()], counts };
  }

  const items = [...current];
  for (const [id, item] of incomingById) {
    const existing = currentById.get(id);
    if (!existing) {
      items.push(item);
      counts.added++;
    } else {
      counts.skipped++;
      if (!sameAssetRecord(existing, item)) counts.keptUserEdits++;
    }
  }
  return { items, counts };
}

export function mergeAssetWorkspace(
  current: AssetWorkspace,
  incoming: AssetWorkspace,
  mode: WorkspaceLoadMode,
): WorkspaceMergeResult {
  const types = mergeEntities(current.assetTypes, incoming.assetTypes, (t) => t.uuid, mode);
  const assets = mergeEntities(current.assets, incoming.assets, (a) => a.assetId, mode);
  return {
    workspace: { assetTypes: types.items, assets: assets.items },
    assets: assets.counts,
    assetTypes: types.counts,
  };
}
