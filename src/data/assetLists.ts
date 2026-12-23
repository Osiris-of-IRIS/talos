/** Writes the asset list, which is no OSCAL document. Decision IDs: ADR-0026, ADR-0042. */
import type { Asset, AssetType } from '@/models/asset';
import type { getDb } from './db';

/**
 * Replace both the assets and asset-types stores in a single IndexedDB transaction, so a failure
 * partway through (e.g. a quota error) rolls back both writes instead of leaving them mutually
 * inconsistent (new types with stale assets, or vice versa).
 */
export async function replaceAssetLists(
  db: Awaited<ReturnType<typeof getDb>>,
  types: AssetType[],
  assets: Asset[],
): Promise<void> {
  const tx = db.transaction(['assetTypes', 'assets'], 'readwrite');
  // Mark tx.done "handled" immediately: our explicit tx.abort() below (for a synchronous request
  // failure IndexedDB wouldn't otherwise auto-abort on) makes it reject on a path that never
  // reaches the `await tx.done` below, which would otherwise surface as an unhandled rejection.
  const done = tx.done.catch(() => undefined);
  const typesStore = tx.objectStore('assetTypes');
  const assetsStore = tx.objectStore('assets');
  try {
    await Promise.all([typesStore.clear(), assetsStore.clear()]);
    await Promise.all([
      ...types.map((t) => typesStore.put(t)),
      ...assets.map((a) => assetsStore.put(a)),
    ]);
    await tx.done;
  } catch (err) {
    // IndexedDB only auto-aborts (and rolls back) on an *async* request failure; a request that
    // throws synchronously (e.g. `put()` on a record missing its keyPath) never becomes a
    // transactional request at all, so it wouldn't roll back the writes already made in this
    // transaction unless we abort explicitly here.
    try {
      tx.abort();
    } catch {
      // already aborted/finished — nothing to do.
    }
    await done;
    throw err;
  }
}
