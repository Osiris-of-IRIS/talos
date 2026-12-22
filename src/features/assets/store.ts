/**
 * Assets workspace store (ADR-0026) — the SSP-bootstrap input data. Not an OSCAL artifact type,
 * so this is a bespoke store rather than `createArtifactStore`; a CSV-trio upload **replaces**
 * the whole asset list (re-upload = re-sync, not merge), matching "the asset list" as a single
 * unit of data rather than individually-authored records. The shipped example workspace is the
 * one source that can also be *merged* in (ADR-0042, `loadExample`).
 */
import { create } from 'zustand';
import { getDb } from '@/data/db';
import {
  parseAssetTypesCsv,
  parseAssetsCsv,
  parseAssetTypeMappingsCsv,
  applyAssetTypeMappings,
  crossCheckAssets,
  parseAssetWorkspaceJson,
  type Asset,
  type AssetType,
} from '@/models/asset';
import { createSelectionSlice, type SelectionSlice } from '@/features/shared/selectionSlice';
import {
  mergeAssetWorkspace,
  type WorkspaceLoadMode,
} from '@/models/assetWorkspaceMerge';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import {
  loadExampleWorkspace,
  reportExampleLoaded,
  reportExampleLoadFailed,
  type ExampleLoadResult,
} from './exampleWorkspace';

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

export interface AssetsState extends SelectionSlice {
  assets: Asset[];
  assetTypes: AssetType[];
  loading: boolean;
  error: string | null;
  /** Non-blocking cross-check warnings from the most recent import (e.g. unknown asset_type refs). */
  warnings: string[];
  load: () => Promise<void>;
  /** Replace the whole asset list from the three golden-data-shaped CSV files. */
  importCsvTrio: (assetTypesText: string, assetsText: string, mappingsText: string) => Promise<void>;
  /** Replace the whole asset list from a single combined workspace JSON file (ADR-0031). */
  importJson: (text: string) => Promise<void>;
  /**
   * Load the shipped example workspace (ADR-0042): `merge` adds missing entries and keeps the
   * user's own (by asset-id / asset-type uuid), `replace` makes the workspace exactly the example.
   * Reads the current lists from IndexedDB, not from in-memory state, so it is correct even
   * before the first `load()`. The example's SSPs and assessments are stored with it: `merge` adds
   * missing ones, `replace` resets them; the user's own documents stay (ADR-0063 §4). Returns the counts for the caller's feedback.
   */
  loadExample: (mode: WorkspaceLoadMode) => Promise<ExampleLoadResult>;
  clear: () => Promise<void>;
  /** Bulk delete (ADR-0027): removes only the given assets (never asset-types, which would orphan
   * other assets); one reload afterward, not one per item; clears the selection. */
  removeMany: (assetIds: string[]) => Promise<void>;
}

export const useAssetsStore = create<AssetsState>((set, get) => ({
  ...createSelectionSlice<AssetsState>(set, get),
  assets: [],
  assetTypes: [],
  loading: false,
  error: null,
  warnings: [],

  load: async () => {
    // Warnings are ephemeral (tied to the most recent import in this session, never persisted),
    // so a (re)load always clears them — importCsvTrio sets the real ones again right after.
    set({ loading: true, error: null, warnings: [] });
    try {
      const db = await getDb();
      const [assets, assetTypes] = await Promise.all([db.getAll('assets'), db.getAll('assetTypes')]);
      assets.sort((a, b) => a.name.localeCompare(b.name));
      assetTypes.sort((a, b) => a.title.localeCompare(b.title));
      set({ assets, assetTypes, loading: false });
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  },

  importCsvTrio: async (assetTypesText, assetsText, mappingsText) => {
    // Replaces the whole asset list, so any selection from the previous list is now stale.
    set({ error: null, warnings: [], selected: new Set() });
    const types = applyAssetTypeMappings(
      parseAssetTypesCsv(assetTypesText),
      parseAssetTypeMappingsCsv(mappingsText),
    );
    const assets = parseAssetsCsv(assetsText);
    const warnings = crossCheckAssets(assets, types);

    const db = await getDb();
    await replaceAssetLists(db, types, assets);

    await get().load();
    set({ warnings });
  },

  importJson: async (text) => {
    // Replaces the whole asset list, so any selection from the previous list is now stale.
    set({ error: null, warnings: [], selected: new Set() });
    const { assetTypes: types, assets } = parseAssetWorkspaceJson(text);
    const warnings = crossCheckAssets(assets, types);

    const db = await getDb();
    await replaceAssetLists(db, types, assets);

    await get().load();
    set({ warnings });
  },

  loadExample: async (mode) => {
    // Replaces or extends the list, so any selection from the previous list is now stale.
    set({ error: null, warnings: [], selected: new Set() });
    const started = performance.now();
    try {
      const [example, exampleDocuments] = await Promise.all([loadExampleWorkspace(), loadExampleDocuments()]);
      const db = await getDb();
      const [assets, assetTypes] = await Promise.all([db.getAll('assets'), db.getAll('assetTypes')]);
      const wasEmpty = assets.length === 0 && assetTypes.length === 0;
      const merged = mergeAssetWorkspace({ assets, assetTypes }, example, mode);
      await replaceAssetLists(db, merged.workspace.assetTypes, merged.workspace.assets);
      const result = { ...merged, documents: await storeExampleDocuments(exampleDocuments, mode) };
      reportExampleLoaded(wasEmpty ? 'fresh' : mode, result, Math.round(performance.now() - started));
      await get().load();
      set({ warnings: crossCheckAssets(result.workspace.assets, result.workspace.assetTypes) });
      return result;
    } catch (err) {
      reportExampleLoadFailed(mode, err);
      throw err;
    }
  },

  clear: async () => {
    const db = await getDb();
    const tx = db.transaction(['assets', 'assetTypes'], 'readwrite');
    await Promise.all([tx.objectStore('assets').clear(), tx.objectStore('assetTypes').clear()]);
    await tx.done;
    await get().load();
    set({ selected: new Set() });
  },

  removeMany: async (assetIds) => {
    const db = await getDb();
    const tx = db.transaction('assets', 'readwrite');
    await Promise.all(assetIds.map((assetId) => tx.store.delete(assetId)));
    await tx.done;
    await get().load();
    set({ selected: new Set() });
  },
}));
