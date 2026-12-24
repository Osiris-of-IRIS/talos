/**
 * Assets workspace store (ADR-0026): CSV-trio upload replaces the whole asset list.
 * Covers TEST-ASSET-03.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { useAssetsStore } from '@/features/assets/store';
import { replaceAssetLists } from '@/data/assetLists';
import { serializeAssetWorkspaceJson } from '@/models/asset';
import type { AssetType } from '@/models/asset';

const GOLDEN_DIR = join(__dirname, '../data/golden/community-institute');
function readGolden(name: string): string {
  return readFileSync(join(GOLDEN_DIR, name), 'utf-8');
}

const ASSETS_HEADER = 'asset-id,name,asset-type,description,security-sensitivity-level,information-types';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({
    assets: [],
    assetTypes: [],
    loading: false,
    error: null,
    warnings: [],
    selected: new Set(),
  });
});

async function seedThreeAssets() {
  await useAssetsStore
    .getState()
    .importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      `${ASSETS_HEADER}\n` + 'A1,First,client-pc,,,\nA2,Second,client-pc,,,\nA3,Third,client-pc,,,\n',
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,837781a4-7b47-4695-9545-a3310eac7a66\n',
    );
}

describe('useAssetsStore', () => {
  it('imports the golden Community Institute Auckland CSV trio with no warnings', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      readGolden('asset_types.csv'),
      readGolden('assets.csv'),
      readGolden('mappings.csv'),
    );
    const state = useAssetsStore.getState();
    expect(state.assets).toHaveLength(97);
    expect(state.assetTypes).toHaveLength(26);
    expect(state.warnings).toEqual([]);
  });

  it('surfaces a non-blocking warning for an asset referencing an unknown asset type', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      `${ASSETS_HEADER}\nX1,Ghost,phantom,,,\n`,
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,837781a4-7b47-4695-9545-a3310eac7a66\n',
    );
    const state = useAssetsStore.getState();
    expect(state.assets).toHaveLength(1); // stored anyway (draft-friendly, non-blocking)
    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]).toMatchObject({ code: 'asset-type-unknown', params: { type: 'phantom' } });
  });

  it('replaces (not merges) the asset list on re-upload', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      `${ASSETS_HEADER}\nC1,First,client-pc,,,\n`,
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,837781a4-7b47-4695-9545-a3310eac7a66\n',
    );
    await store.importCsvTrio(
      'uuid,title\nserver,Server\n',
      `${ASSETS_HEADER}\nS1,Second,server,,,\n`,
      'asset_type_uuid,targetobj_class_uuid\nserver,19c946fc-e991-44ee-87c5-7bbe5d5aaf55\n',
    );
    const state = useAssetsStore.getState();
    expect(state.assets).toHaveLength(1);
    expect(state.assets[0]!.assetId).toBe('S1');
    expect(state.assetTypes).toHaveLength(1);
    expect(state.assetTypes[0]!.uuid).toBe('server');
  });

  it('clear() empties both stores', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      readGolden('asset_types.csv'),
      readGolden('assets.csv'),
      readGolden('mappings.csv'),
    );
    await useAssetsStore.getState().clear();
    const state = useAssetsStore.getState();
    expect(state.assets).toEqual([]);
    expect(state.assetTypes).toEqual([]);
  });

  it('clear() also resets stale warnings from a prior import', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      `${ASSETS_HEADER}\nX1,Ghost,phantom,,,\n`,
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,837781a4-7b47-4695-9545-a3310eac7a66\n',
    );
    expect(useAssetsStore.getState().warnings).toHaveLength(1);

    await useAssetsStore.getState().clear();
    expect(useAssetsStore.getState().warnings).toEqual([]);
  });

  it('rolls back both stores if the write fails partway through the shared transaction', async () => {
    const store = useAssetsStore.getState();
    await store.importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      `${ASSETS_HEADER}\nC1,First,client-pc,,,\n`,
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,837781a4-7b47-4695-9545-a3310eac7a66\n',
    );

    // Exercise replaceAssetLists directly (below the CSV-parsing layer, which validates uuids
    // before they ever reach IndexedDB) with a batch whose second item is missing its keyPath —
    // IndexedDB rejects that `put` synchronously and aborts the whole transaction.
    const db = await getDb();
    const badTypes = [{ title: 'Server' } as unknown as AssetType];
    await expect(replaceAssetLists(db, badTypes, [])).rejects.toThrow();

    // The transaction aborted, so the pre-existing data (from the successful import above) must
    // still be intact — not partially overwritten with the failed batch's assetTypes.
    await useAssetsStore.getState().load();
    const state = useAssetsStore.getState();
    expect(state.assetTypes.map((t) => t.uuid)).toEqual(['client-pc']);
    expect(state.assets.map((a) => a.assetId)).toEqual(['C1']);
  });

  it('removeMany deletes only the given assets, leaving asset types untouched, and clears the selection', async () => {
    await seedThreeAssets();
    const store = useAssetsStore.getState();
    store.toggleSelected('A1');
    store.toggleSelected('A2');

    await useAssetsStore.getState().removeMany(['A1', 'A2']);

    const state = useAssetsStore.getState();
    expect(state.assets.map((a) => a.assetId)).toEqual(['A3']);
    expect(state.assetTypes).toHaveLength(1); // asset types are never bulk-deleted with assets
    expect(state.selected.size).toBe(0);
  });

  it('importCsvTrio (re-upload) invalidates any selection from the previous list', async () => {
    await seedThreeAssets();
    useAssetsStore.getState().toggleSelected('A1');
    expect(useAssetsStore.getState().selected.size).toBe(1);

    await useAssetsStore
      .getState()
      .importCsvTrio(
        'uuid,title\nserver,Server\n',
        `${ASSETS_HEADER}\nS1,New,server,,,\n`,
        'asset_type_uuid,targetobj_class_uuid\nserver,19c946fc-e991-44ee-87c5-7bbe5d5aaf55\n',
      );
    expect(useAssetsStore.getState().selected.size).toBe(0);
  });

  it('importJson replaces the whole asset list from a combined workspace file (ADR-0031)', async () => {
    await seedThreeAssets();
    const json = serializeAssetWorkspaceJson(
      [{ uuid: 'server', title: 'Server', targetObjectCategoryUuid: '19c946fc-e991-44ee-87c5-7bbe5d5aaf55' }],
      [{ assetId: 'S1', name: 'New', assetType: 'server', description: '', securitySensitivityLevel: '', informationTypes: '' }],
    );

    await useAssetsStore.getState().importJson(json);

    const state = useAssetsStore.getState();
    expect(state.assets.map((a) => a.assetId)).toEqual(['S1']);
    expect(state.assetTypes.map((t) => t.uuid)).toEqual(['server']);
    expect(state.selected.size).toBe(0); // previous selection invalidated by the replace
  });

  it('importJson surfaces a non-blocking warning for an asset referencing an unknown asset type', async () => {
    const json = serializeAssetWorkspaceJson(
      [{ uuid: 'client-pc', title: 'Desktop' }],
      [{ assetId: 'X1', name: 'Ghost', assetType: 'phantom', description: '', securitySensitivityLevel: '', informationTypes: '' }],
    );
    await useAssetsStore.getState().importJson(json);
    const state = useAssetsStore.getState();
    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]).toMatchObject({ code: 'asset-type-unknown', params: { type: 'phantom' } });
  });
});
