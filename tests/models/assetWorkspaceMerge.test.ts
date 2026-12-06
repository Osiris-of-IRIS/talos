/**
 * Replace/merge semantics for loading an asset workspace (the shipped example) into an existing
 * one (ADR-0042): merge adds what is missing and never overwrites an entry the user already has
 * (matched by asset-id / asset-type uuid); replace makes the workspace exactly the incoming one.
 * Neither ever duplicates an id. Pure — no IndexedDB.
 * Decision IDs: ADR-0001, ADR-0026, ADR-0031, ADR-0042.
 * Covers TEST-ASSET-06.
 */
import { describe, it, expect } from 'vitest';
import type { Asset, AssetType, AssetWorkspace } from '@/models/asset';
import { mergeAssetWorkspace, normalizeAssetRecord, sameAssetRecord } from '@/models/assetWorkspaceMerge';

function asset(assetId: string, overrides: Partial<Asset> = {}): Asset {
  return {
    assetId,
    name: `Asset ${assetId}`,
    assetType: 'client-pc',
    description: '',
    securitySensitivityLevel: 'normal',
    informationTypes: '',
    ...overrides,
  };
}

function type(uuid: string, overrides: Partial<AssetType> = {}): AssetType {
  return { uuid, title: `Type ${uuid}`, targetObjectCategoryUuid: 'cat-1', ...overrides };
}

const EXAMPLE: AssetWorkspace = {
  assetTypes: [type('client-pc'), type('server')],
  assets: [asset('C001'), asset('S001', { assetType: 'server' }), asset('S002', { assetType: 'server' })],
};

const EMPTY: AssetWorkspace = { assetTypes: [], assets: [] };

const ids = (ws: AssetWorkspace) => ({
  types: ws.assetTypes.map((t) => t.uuid).sort(),
  assets: ws.assets.map((a) => a.assetId).sort(),
});

describe('normalizeAssetRecord / sameAssetRecord', () => {
  it('treats undefined and empty-string fields as absent (CSV-parsed vs. JSON-shipped records)', () => {
    const fromCsv = asset('C001', { ipv4Address: undefined, fqdn: '', description: '' });
    const fromJson = { assetId: 'C001', name: 'Asset C001', assetType: 'client-pc', securitySensitivityLevel: 'normal' };
    expect(normalizeAssetRecord(fromCsv)).toEqual(fromJson);
    expect(sameAssetRecord(fromCsv, fromJson as Asset)).toBe(true);
  });

  it('detects a changed field, an added field and a removed field', () => {
    expect(sameAssetRecord(asset('C001'), asset('C001', { name: 'Renamed' }))).toBe(false);
    expect(sameAssetRecord(asset('C001'), asset('C001', { fqdn: 'pc.example' }))).toBe(false);
    expect(sameAssetRecord(asset('C001', { fqdn: 'pc.example' }), asset('C001'))).toBe(false);
    expect(sameAssetRecord(type('a'), type('a', { targetObjectCategoryUuid: 'cat-2' }))).toBe(false);
  });

  it('is independent of key order', () => {
    expect(sameAssetRecord({ uuid: 'a', title: 'A' } as AssetType, { title: 'A', uuid: 'a' } as AssetType)).toBe(true);
  });
});

describe('mergeAssetWorkspace — empty workspace', () => {
  it.each(['merge', 'replace'] as const)('%s adds everything', (mode) => {
    const r = mergeAssetWorkspace(EMPTY, EXAMPLE, mode);
    expect(ids(r.workspace)).toEqual(ids(EXAMPLE));
    expect(r.assets).toEqual({ added: 3, updated: 0, skipped: 0, removed: 0, keptUserEdits: 0 });
    expect(r.assetTypes).toEqual({ added: 2, updated: 0, skipped: 0, removed: 0, keptUserEdits: 0 });
  });
});

describe('mergeAssetWorkspace — merge', () => {
  it('is idempotent: loading the example twice adds nothing the second time and never duplicates', () => {
    const once = mergeAssetWorkspace(EMPTY, EXAMPLE, 'merge').workspace;
    const twice = mergeAssetWorkspace(once, EXAMPLE, 'merge');
    expect(twice.workspace.assets).toHaveLength(3);
    expect(twice.workspace.assetTypes).toHaveLength(2);
    expect(twice.workspace).toEqual(once);
    expect(twice.assets).toEqual({ added: 0, updated: 0, skipped: 3, removed: 0, keptUserEdits: 0 });
    expect(twice.assetTypes).toEqual({ added: 0, updated: 0, skipped: 2, removed: 0, keptUserEdits: 0 });
  });

  it('keeps the user’s own entries, including an edited entry with an example id', () => {
    const current: AssetWorkspace = {
      assetTypes: [type('client-pc', { title: 'My PCs' }), type('own-type')],
      assets: [asset('C001', { name: 'My edited PC' }), asset('X999', { assetType: 'own-type' })],
    };
    const r = mergeAssetWorkspace(current, EXAMPLE, 'merge');
    expect(ids(r.workspace)).toEqual({
      types: ['client-pc', 'own-type', 'server'],
      assets: ['C001', 'S001', 'S002', 'X999'],
    });
    expect(r.workspace.assets.find((a) => a.assetId === 'C001')?.name).toBe('My edited PC');
    expect(r.workspace.assetTypes.find((t) => t.uuid === 'client-pc')?.title).toBe('My PCs');
    expect(r.assets).toEqual({ added: 2, updated: 0, skipped: 1, removed: 0, keptUserEdits: 1 });
    expect(r.assetTypes).toEqual({ added: 1, updated: 0, skipped: 1, removed: 0, keptUserEdits: 1 });
  });

  it('does not mutate its inputs', () => {
    const current: AssetWorkspace = { assetTypes: [type('client-pc')], assets: [asset('C001')] };
    const snapshot = structuredClone(current);
    const exampleSnapshot = structuredClone(EXAMPLE);
    mergeAssetWorkspace(current, EXAMPLE, 'merge');
    mergeAssetWorkspace(current, EXAMPLE, 'replace');
    expect(current).toEqual(snapshot);
    expect(EXAMPLE).toEqual(exampleSnapshot);
  });
});

describe('mergeAssetWorkspace — replace', () => {
  it('makes the workspace exactly the incoming one and counts updated / unchanged / removed', () => {
    const current: AssetWorkspace = {
      assetTypes: [type('client-pc'), type('own-type')],
      assets: [asset('C001', { name: 'My edited PC' }), asset('S001', { assetType: 'server' }), asset('X999')],
    };
    const r = mergeAssetWorkspace(current, EXAMPLE, 'replace');
    expect(r.workspace).toEqual(EXAMPLE);
    expect(r.workspace.assets.find((a) => a.assetId === 'C001')?.name).toBe('Asset C001');
    expect(r.assets).toEqual({ added: 1, updated: 1, skipped: 1, removed: 1, keptUserEdits: 0 });
    expect(r.assetTypes).toEqual({ added: 1, updated: 0, skipped: 1, removed: 1, keptUserEdits: 0 });
  });
});

describe('mergeAssetWorkspace — duplicate ids in the incoming data', () => {
  it.each(['merge', 'replace'] as const)('%s keeps the first occurrence only', (mode) => {
    const incoming: AssetWorkspace = {
      assetTypes: [type('client-pc'), type('client-pc', { title: 'dup' })],
      assets: [asset('C001'), asset('C001', { name: 'dup' })],
    };
    const r = mergeAssetWorkspace(EMPTY, incoming, mode);
    expect(r.workspace.assets).toEqual([asset('C001')]);
    expect(r.workspace.assetTypes).toEqual([type('client-pc')]);
    expect(r.assets.added).toBe(1);
  });
});
