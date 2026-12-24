/**
 * Contract: the example asset workspace shipped with the app (the "Load example environment"
 * button on #/assets, ADR-0042) must agree with the PO-approved golden Community Institute Auckland data
 * (tests/data/golden/community-institute/) and reference only target-object categories that exist in the BSI
 * upstream snapshot (tests/data/bsi/, commit 685defc) — in particular desktop PCs map to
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
  readFileSync(join(__dirname, '../../src/data/examples/community-institute-asset-workspace.json'), 'utf-8'),
);
const goldenMappings = parseAssetTypeMappingsCsv(read('golden/community-institute/mappings.csv'));
const goldenTypes = applyAssetTypeMappings(parseAssetTypesCsv(read('golden/community-institute/asset_types.csv')), goldenMappings);
const goldenAssets = parseAssetsCsv(read('golden/community-institute/assets.csv'));
const categories = buildCategoryIndex(parseTargetObjectCategoriesCsv(read('bsi/target_object_categories.csv')));

const MOBILE_ENDGERAETE = '837781a4-7b47-4695-9545-a3310eac7a66';
const IT_SYSTEME = '427da6dd-d744-4b2b-88b7-f0a695f21e14';
const INTERNE_NETZSEGMENTE = '8ef347e7-ea3f-4624-b0f3-2af728443301';
const EXTERNE_NETZANSCHLUESSE = 'a9521914-ccf9-4c20-8eef-2dd912fb815d';
const MITARBEITENDE = '9d0465aa-a31f-465f-99c8-7a383322b2a4';

describe('shipped example asset workspace (TEST-ASSET-05)', () => {
  it('is the Community Institute Auckland workspace: 26 asset types, 97 assets, unique ids, no dangling types', () => {
    expect(example.assetTypes).toHaveLength(26);
    expect(example.assets).toHaveLength(97);
    expect(new Set(example.assetTypes.map((t) => t.uuid)).size).toBe(26);
    expect(new Set(example.assets.map((a) => a.assetId)).size).toBe(97);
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
      .filter((t) => goldenMappings.get(t.uuid)?.join() !== t.targetObjectCategoryUuid)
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

  it('is field-for-field identical to the golden data (same ids, same values)', () => {
    expect(example.assetTypes.map((t) => t.uuid).sort()).toEqual(goldenTypes.map((t) => t.uuid).sort());
    expect(example.assets.map((a) => a.assetId).sort()).toEqual(goldenAssets.map((a) => a.assetId).sort());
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

  it('gives every asset at least one information type from the shared vocabulary (PO 2026-12-20, ADR-0056)', () => {
    const empty = example.assets.filter((a) => a.informationTypes.trim() === '').map((a) => a.assetId);
    expect(empty).toEqual([]);
    // Rooms, buildings and service providers reuse the types the systems already have: no new words.
    const ownTypes = (a: (typeof example.assets)[number]) => a.informationTypes.split(',').map((s) => s.trim());
    const roomLike = /^(R|GB|D)\d/;
    const vocabulary = new Set(example.assets.filter((a) => !roomLike.test(a.assetId)).flatMap(ownTypes));
    const unknown = example.assets.filter((a) => roomLike.test(a.assetId)).flatMap((a) => ownTypes(a).filter((t) => !vocabulary.has(t)).map((t) => `${a.assetId}: ${t}`));
    expect(unknown).toEqual([]);
  });

  it('models the internal network, the internet connection and the staff as full assets (PO 2026-12-05)', () => {
    const byId = new Map(example.assets.map((a) => [a.assetId, a]));
    for (const id of ['N901', 'N902', 'U001']) {
      const a = byId.get(id)!;
      expect(a.description, `${id} description`).not.toBe('');
      expect(['normal', 'erhöht', 'hoch'], `${id} sensitivity`).toContain(a.securitySensitivityLevel);
      expect(a.informationTypes, `${id} information types`).not.toBe('');
      expect(a.physicalLocation, `${id} location`).toBeTruthy();
    }
    expect(byId.get('N902')?.vendorName).toBe('Telfcom'); // the Community Institute Auckland telecom provider (D004)
    const typeByUuid = new Map(example.assetTypes.map((t) => [t.uuid, t]));
    expect(typeByUuid.get('network-internal')?.targetObjectCategoryUuid).toBe(INTERNE_NETZSEGMENTE);
    expect(typeByUuid.get('network-external')?.targetObjectCategoryUuid).toBe(EXTERNE_NETZANSCHLUESSE);
    expect(typeByUuid.get('users')?.targetObjectCategoryUuid).toBe(MITARBEITENDE);
    expect(categories.get(MITARBEITENDE)?.title).toBe('Mitarbeitende');
  });
});
