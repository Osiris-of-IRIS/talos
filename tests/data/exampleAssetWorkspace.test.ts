/**
 * Contract: the example asset workspace shipped with the app (the "Load example environment"
 * button on #/assets, ADR-0042) must agree with the PO-approved golden RecPlast data
 * (tests/data/golden/recplast/) and reference only target-object categories that exist in the BSI
 * upstream snapshot (tests/data/bsi/, commit c3f3785) — in particular desktop PCs map to
 * "IT-Systeme", not to "Mobile Endgeräte" (ADR-0039).
 * Decision IDs: ADR-0001, ADR-0026, ADR-0031, ADR-0039, ADR-0042.
 * Covers TEST-ASSET-05.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyAssetTypeMappings,
  crossCheckAssets,
  parseAssetTypeMappingsCsv,
  parseAssetTypesCsv,
  parseAssetsCsv,
  parseAssetWorkspaceJson,
} from '@/models/asset';
import { normalizeAssetRecord } from '@/models/assetWorkspaceMerge';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import { buildCategoryIndex } from '@/data/targetObjectHierarchy';

const read = (rel: string) => readFileSync(join(__dirname, rel), 'utf-8');

const example = parseAssetWorkspaceJson(
  readFileSync(join(__dirname, '../../src/data/examples/recplast-asset-workspace.json'), 'utf-8'),
);
const goldenMappings = parseAssetTypeMappingsCsv(read('golden/recplast/mappings.csv'));
const goldenTypes = applyAssetTypeMappings(parseAssetTypesCsv(read('golden/recplast/asset_types.csv')), goldenMappings);
const goldenAssets = parseAssetsCsv(read('golden/recplast/assets.csv'));
const categories = buildCategoryIndex(parseTargetObjectCategoriesCsv(read('bsi/target_object_categories.csv')));

const MOBILE_ENDGERAETE = '837781a4-7b47-4695-9545-a3310eac7a66';
const IT_SYSTEME = '427da6dd-d744-4b2b-88b7-f0a695f21e14';

describe('shipped example asset workspace (TEST-ASSET-05)', () => {
  it('is the PO-provided RecPlast workspace: 23 asset types, 94 assets, unique ids, no dangling types', () => {
    expect(example.assetTypes).toHaveLength(23);
    expect(example.assets).toHaveLength(94);
    expect(new Set(example.assetTypes.map((t) => t.uuid)).size).toBe(23);
    expect(new Set(example.assets.map((a) => a.assetId)).size).toBe(94);
    expect(crossCheckAssets(example.assets, example.assetTypes)).toEqual([]);
    for (const a of example.assets) {
      expect(a.assetId && a.name && a.assetType, `asset ${a.assetId}`).toBeTruthy();
    }
    for (const t of example.assetTypes) {
      expect(t.uuid && t.title && t.targetObjectCategoryUuid, `type ${t.uuid}`).toBeTruthy();
    }
  });

  it('maps every asset type exactly like the golden mappings.csv', () => {
    const mismatches = example.assetTypes
      .filter((t) => goldenMappings.get(t.uuid) !== t.targetObjectCategoryUuid)
      .map((t) => `${t.uuid}: example ${t.targetObjectCategoryUuid}, golden ${goldenMappings.get(t.uuid)}`);
    expect(mismatches).toEqual([]);
  });

  it('references only target-object categories that exist in the BSI upstream snapshot', () => {
    const missing = example.assetTypes
      .filter((t) => !categories.has(t.targetObjectCategoryUuid!))
      .map((t) => `${t.uuid} -> ${t.targetObjectCategoryUuid}`);
    expect(missing).toEqual([]);
  });

  it('maps desktop PCs to IT-Systeme and laptops to Mobile Endgeräte (ADR-0039)', () => {
    const byUuid = new Map(example.assetTypes.map((t) => [t.uuid, t]));
    expect(byUuid.get('client-pc')?.targetObjectCategoryUuid).toBe(IT_SYSTEME);
    expect(byUuid.get('laptop')?.targetObjectCategoryUuid).toBe(MOBILE_ENDGERAETE);
    expect(categories.get(IT_SYSTEME)?.title).toBe('IT-Systeme');
  });

  it('is a field-for-field subset of the golden data (types and assets)', () => {
    const goldenTypeByUuid = new Map(goldenTypes.map((t) => [t.uuid, t]));
    for (const t of example.assetTypes) {
      expect(normalizeAssetRecord(t), `type ${t.uuid}`).toEqual(normalizeAssetRecord(goldenTypeByUuid.get(t.uuid) ?? {}));
    }
    const goldenAssetById = new Map(goldenAssets.map((a) => [a.assetId, a]));
    for (const a of example.assets) {
      expect(normalizeAssetRecord(a), `asset ${a.assetId}`).toEqual(
        normalizeAssetRecord(goldenAssetById.get(a.assetId) ?? {}),
      );
    }
  });

  it('documents exactly which golden entries the example does not contain', () => {
    // The golden set carries three extra test entries (internal network, internet uplink, staff)
    // that are not part of the PO-provided example file. If either side changes, revisit ADR-0042.
    const exampleTypes = new Set(example.assetTypes.map((t) => t.uuid));
    const exampleAssets = new Set(example.assets.map((a) => a.assetId));
    expect(goldenTypes.map((t) => t.uuid).filter((u) => !exampleTypes.has(u)).sort()).toEqual([
      'network-external',
      'network-internal',
      'users',
    ]);
    expect(goldenAssets.map((a) => a.assetId).filter((id) => !exampleAssets.has(id)).sort()).toEqual([
      'N901',
      'N902',
      'U001',
    ]);
  });
});
