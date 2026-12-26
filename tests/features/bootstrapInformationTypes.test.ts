/**
 * Information types of bootstrapped SSPs (ADR-0056, PO 2026-12-20): an asset's own comma-separated
 * types, else the types of the assets at the same physical location (Maximumprinzip, as in BSI's
 * Community Institute Auckland example), else the default the user entered; the ISMS-wide SSP gets the union over every
 * asset in scope. Every SSP generated from the shipped example has at least one information type,
 * so it can pass the compliance gate as an assessment input (#11).
 * Covers TEST-BOOTSTRAP-12.
 */
import { describe, it, expect } from 'vitest';
import { inEnglish } from '../messageTexts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseInformationTypes,
  resolveInformationTypes,
  unionInformationTypes,
} from '@/features/bootstrap/informationTypes';
import { buildAssetSystemCharacteristics, buildOverallSystemCharacteristics } from '@/features/bootstrap/planBuilders';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { generateNist } from '@/features/bootstrap/generateNist';
import { generateSingleSystem } from '@/features/bootstrap/generateSingleSystem';
import { ISMS_CORRELATION_KEY } from '@/features/bootstrap/bootstrapProvenance';
import { parseAssetWorkspaceJson, type Asset } from '@/models/asset';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { StoredArtifact } from '@/data/db';
import kernelDoc from '../data/bsi/grundschutz-plusplus-excerpt.json';

const asset = (assetId: string, informationTypes: string, physicalLocation?: string): Asset => ({
  assetId,
  name: assetId,
  assetType: 'x',
  description: '',
  securitySensitivityLevel: 'normal',
  informationTypes,
  ...(physicalLocation ? { physicalLocation } : {}),
});

describe('information types (TEST-BOOTSTRAP-12)', () => {
  it('parses a comma-separated list, trimmed, without duplicates', () => {
    expect(parseInformationTypes('Finanzdaten, Personaldaten,,Finanzdaten ')).toEqual(['Finanzdaten', 'Personaldaten']);
    expect(parseInformationTypes('')).toEqual([]);
  });

  it('keeps an asset’s own types, inherits by same location, then the default', () => {
    const assets = [
      asset('S1', 'Finanzdaten', 'Serverraum Bad Godesberg'),
      asset('S2', 'Personaldaten, Finanzdaten', 'serverraum,  bad godesberg'),
      asset('R1', '', 'Serverraum, Bad Godesberg'),
      asset('R2', '', 'Keller'),
      asset('D1', ''),
    ];
    const r = resolveInformationTypes(assets, 'Bürodokumente');
    expect(r.byAssetId.get('S1')).toEqual(['Finanzdaten']);
    expect(r.byAssetId.get('R1')).toEqual(['Finanzdaten', 'Personaldaten']);
    expect(r.sourceByAssetId.get('R1')).toBe('location');
    expect(r.byAssetId.get('R2')).toEqual(['Bürodokumente']);
    expect(r.sourceByAssetId.get('D1')).toBe('default');
    expect(r.missing).toEqual([]);
  });

  it('only inherits from assets with their own types (no chains), and reports what stays empty', () => {
    const r = resolveInformationTypes([asset('R1', '', 'Raum 1'), asset('R2', '', 'Raum 1')]);
    expect(r.byAssetId.get('R1')).toEqual([]);
    expect(r.missing).toEqual(['R1', 'R2']);
  });

  it('builds one OSCAL information type per entry; the ISMS SSP gets the union', () => {
    const sc = buildAssetSystemCharacteristics(asset('S2', 'Personaldaten, Finanzdaten'), 'k', ['Personaldaten', 'Finanzdaten']);
    expect(sc.systemInformation.informationTypes.map((t) => t.title)).toEqual(['Personaldaten', 'Finanzdaten']);
    expect(unionInformationTypes([['b', 'a'], ['a', 'c']])).toEqual(['a', 'b', 'c']);
    const isms = buildOverallSystemCharacteristics('ISMS', ISMS_CORRELATION_KEY, ['a', 'b']);
    expect(isms.systemInformation.informationTypes.map((t) => t.title)).toEqual(['a', 'b']);
  });

  // The shipped example, bootstrapped BSI-style and NIST-style: no SSP without information types.
  const example = parseAssetWorkspaceJson(
    readFileSync(join(__dirname, '../../src/data/examples/community-institute-asset-workspace.json'), 'utf-8'),
  );
  const categoryRows = parseTargetObjectCategoriesCsv(
    readFileSync(join(__dirname, '../data/bsi/target_object_categories.csv'), 'utf-8'),
  );
  const catalog = kernelDoc.catalog as unknown as Catalog;

  it('every BSI-style SSP of the example has information types; the ISMS SSP has all of them', () => {
    const { plans } = generateBsi({ ...example, categoryRows, catalog, ismsSystemName: 'ISMS' });
    expect(plans.length).toBeGreaterThan(1);
    for (const p of plans) {
      expect(p.systemCharacteristics.systemInformation.informationTypes.length, p.correlationKey).toBeGreaterThan(0);
    }
    const isms = plans.find((p) => p.correlationKey === ISMS_CORRELATION_KEY)!;
    const all = unionInformationTypes(example.assets.map((a) => parseInformationTypes(a.informationTypes)));
    expect(isms.systemCharacteristics.systemInformation.informationTypes.map((t) => t.title)).toEqual(all);
  });

  it('NIST-style and Single System apply the same rules and the default', () => {
    const catalogRecord = { uuid: catalog.uuid, type: 'catalog', origin: 'user', createdAt: '', updatedAt: '', artifact: catalog } as StoredArtifact<Catalog>;
    const pUuid = 'aaaaaaaa-0000-4000-8000-0000000000b1';
    const profile = {
      uuid: pUuid, type: 'profile', origin: 'user', createdAt: '', updatedAt: '',
      artifact: { uuid: pUuid, metadata: { title: 'P', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-20T10:00:00Z' }, imports: [{ href: `#${catalog.uuid}`, includeAll: {} }] },
    } as StoredArtifact<Profile>;
    const assets = [asset('S1', 'Finanzdaten', 'Raum 1'), asset('R1', '', 'Raum 1'), asset('X1', '')];
    const assetTypes = [{ uuid: 'x', title: 'X', targetObjectCategoryUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14' }];
    const nist = generateNist({ assets, assetTypes, categoryRows, profile, catalogs: [catalogRecord], profiles: [profile], defaultInformationTypes: 'Bürodokumente' });
    const titles = (k: string) => nist.plans.find((p) => p.correlationKey.endsWith(k))!.systemCharacteristics.systemInformation.informationTypes.map((t) => t.title);
    expect(titles('R1')).toEqual(['Finanzdaten']);
    expect(titles('X1')).toEqual(['Bürodokumente']);

    const single = generateSingleSystem({
      asset: assets[1]!, assetType: undefined, source: { type: 'catalog', catalog }, catalogs: [catalogRecord], profiles: [],
      workspaceAssets: assets,
    });
    expect(single.plans[0]!.systemCharacteristics.systemInformation.informationTypes.map((t) => t.title)).toEqual(['Finanzdaten']);
  });

  it('warns once, naming every asset left without information types (and the ISMS SSP if it has none)', () => {
    const assetTypes = [{ uuid: 'x', title: 'X', targetObjectCategoryUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14' }];
    const { warnings } = generateBsi({ assets: [asset('X1', ''), asset('X2', '')], assetTypes, categoryRows, catalog, ismsSystemName: 'ISMS' });
    const w = warnings.map(inEnglish).filter((x) => x.includes('information type'));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('X1');
    expect(w[0]).toContain('X2');
    const isms = generateBsi({ assets: [asset('X1', '')], assetTypes, categoryRows, catalog, ismsSystemName: 'ISMS' });
    expect(isms.warnings.map(inEnglish).find((x) => x.includes('information type'))).toContain('ISMS');
  });
});
