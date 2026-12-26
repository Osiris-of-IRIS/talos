/**
 * Search and filters of the asset list (ADR-0106 §4). Decision IDs: ADR-0001, ADR-0106. Covers TEST-ASSET-09.
 */
import { describe, expect, it } from 'vitest';
import type { Asset } from '@/models/asset';
import { assetOptions, filterAssets, NOBODY, NO_ASSET_FILTER } from '@/models/assetFilter';

const asset = (assetId: string, name: string, assetType: string, more: Partial<Asset> = {}): Asset => ({ assetId, name, assetType, description: '', securitySensitivityLevel: '', informationTypes: '', ...more }) as Asset;
const typeName = (id: string) => ({ server: 'Server (Hostsystem)', laptop: 'Laptop' })[id] ?? id;
const assets = [
  asset('S001', 'Domänen-Controller', 'server', { securitySensitivityLevel: 'hoch', responsible: 'Selin Aydin', ipv4Address: '10.10.9.28' }),
  asset('S002', 'Dateiserver', 'server', { securitySensitivityLevel: 'normal', description: 'Akten der Verwaltung' }),
  asset('L001', 'Laptops Vertrieb', 'laptop', { securitySensitivityLevel: 'normal', responsible: 'Vertriebsleitung' }),
];
const ids = (filter: Partial<typeof NO_ASSET_FILTER>) => filterAssets(assets, { ...NO_ASSET_FILTER, ...filter }, typeName).map((a) => a.assetId);

describe('filterAssets', () => {
  it.each([
    [{}, ['S001', 'S002', 'L001']],
    [{ text: '  DOMÄNEN ' }, ['S001']],
    [{ text: 's002' }, ['S002']],
    [{ text: 'hostsystem akten' }, ['S002']],
    [{ text: '10.10.9' }, ['S001']],
    [{ text: 'aydin' }, ['S001']],
    [{ text: 'server laptop' }, []],
    [{ type: 'server', need: 'normal' }, ['S002']],
    [{ responsible: 'Vertriebsleitung' }, ['L001']],
    [{ responsible: NOBODY }, ['S002']],
    [{ need: 'unknown' }, []],
  ])('%j', (filter, expected) => expect(ids(filter)).toEqual(expected));
});

it('offers the values there are, with their number, by name; nobody comes last', () => {
  const options = assetOptions(assets, typeName);
  expect(options.type).toEqual([{ value: 'laptop', label: 'Laptop', count: 1 }, { value: 'server', label: 'Server (Hostsystem)', count: 2 }]);
  expect(options.need).toEqual([{ value: 'hoch', label: 'hoch', count: 1 }, { value: 'normal', label: 'normal', count: 2 }]);
  expect(options.responsible.map((o) => o.value)).toEqual(['Selin Aydin', 'Vertriebsleitung', NOBODY]);
  expect(assetOptions([], typeName)).toEqual({ type: [], need: [], responsible: [] });
});
