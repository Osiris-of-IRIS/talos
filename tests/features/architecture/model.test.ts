/**
 * The organization as a drawing (ADR-0091): where each asset stands, what depends on it, and the state of its SSP.
 * Decision IDs: ADR-0001, ADR-0091. Covers TEST-ARCH-01.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildArchitecture, dependentsOf, sspOfAssets, sumOf, withRelation, type TreeNode } from '@/features/architecture/model';
import { KIND_BY_CATEGORY, kindResolver } from '@/data/assetKinds';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import { crossCheckAssets, parseAssetsCsv, serializeAssetsCsv, type Asset } from '@/models/asset';
import { createBlankSsp } from '@/features/ssps/blank';
import type { SspPosture } from '@/features/dashboard/posture';
import example from '@/data/examples/community-institute-asset-workspace.json';

const asset = (assetId: string, more: Partial<Asset> = {}): Asset => ({ assetId, name: assetId, assetType: 't', description: '', securitySensitivityLevel: '', informationTypes: '', ...more });
const kinds: Record<string, string> = { B: 'site', R: 'site', S: 'system', A: 'application', N: 'network', U: 'people', D: 'service' };
const build = (...assets: Asset[]) => buildArchitecture(assets, (a) => (kinds[a.assetId[0]!] ?? 'other') as never);
const shape = (n: TreeNode): string => (n.children.length ? `${n.id}(${n.children.map(shape).join(' ')})` : n.id);

describe('where things stand', () => {
  it('rooms in buildings, systems in rooms, virtual systems and applications on what they run on', () => {
    const a = build(asset('B1'), asset('R1', { locatedIn: 'B1' }), asset('S1', { locatedIn: 'R1' }), asset('S2', { runsOn: 'S1', locatedIn: 'R1' }), asset('A1', { runsOn: 'S2' }));
    expect(a.sites.map(shape)).toEqual(['B1(R1(S1(S2(A1))))']);
    expect(a.elsewhere).toEqual([]);
  });

  it('an application on several systems stands on each', () => {
    const a = build(asset('S1'), asset('S2'), asset('A1', { runsOn: 'S1, S2' }));
    expect(a.elsewhere.flatMap((g) => g.nodes).map(shape)).toEqual(['S1(A1)', 'S2(A1)']);
  });

  it('what has no place is grouped by kind; without relations the location as text is the place', () => {
    const a = build(asset('D1'), asset('A1', { locatedIn: 'D1' }), asset('U1'), asset('S1', { physicalLocation: 'Bonn' }), asset('S2', { physicalLocation: 'Bonn' }));
    expect(a.elsewhere.map((g) => [g.kind, g.nodes.map(shape)])).toEqual([['people', ['U1']], ['service', ['D1(A1)']]]);
    expect(a.sites.map((s) => [s.title, s.children.map((c) => c.id)])).toEqual([['Bonn', ['S1', 'S2']]]);
  });

  it('no asset is lost: circles, itself, unknown ids', () => {
    const a = build(asset('R1', { locatedIn: 'R2' }), asset('R2', { locatedIn: 'R1' }), asset('S1', { runsOn: 'S1' }), asset('S3', { runsOn: 'S4' }), asset('S4', { runsOn: 'S3' }), asset('A1', { runsOn: 'gone' }));
    const seen = new Set<string>();
    const walk = (n: TreeNode) => { seen.add(n.id); n.children.forEach(walk); };
    [...a.sites, ...a.elsewhere.flatMap((g) => g.nodes)].forEach(walk);
    expect([...seen].sort()).toEqual(['A1', 'R1', 'R2', 'S1', 'S3', 'S4']);
  });

  it('knows each connection once and from both ends', () => {
    const a = build(asset('N1', { connectedTo: 'S1, N1, gone' }), asset('S1', { connectedTo: 'N1' }));
    expect(a.connections).toEqual([['N1', 'S1']]);
    expect([a.nodes.get('N1')!.connectedTo, a.nodes.get('S1')!.connectedTo]).toEqual([['S1'], ['N1']]);
  });
});

it('what depends on an asset: what is in it, runs on it, and who uses that', () => {
  const a = build(asset('B1'), asset('R1', { locatedIn: 'B1' }), asset('S1', { locatedIn: 'R1' }), asset('A1', { runsOn: 'S1', usedBy: 'U1' }), asset('U1'), asset('S2', { connectedTo: 'S1' }));
  expect([...dependentsOf(a, 'R1')].sort()).toEqual(['A1', 'S1', 'U1']);
  expect([...dependentsOf(a, 'U1')]).toEqual([]);
});

describe('state', () => {
  const posture = (uuid: string, implemented: number, total: number, more: Partial<SspPosture> = {}): SspPosture => ({ uuid, title: uuid, groups: [], implemented, partly: 0, total, assessed: 0, required: total, open: 0, overdue: 0, unplanned: 0, ...more });
  it('finds the SSP of an asset by its inventory item', () => {
    const ssp = createBlankSsp();
    ssp.systemImplementation.inventoryItems = [{ uuid: 'i', description: '', props: [{ name: 'asset-id', value: 'S1' }] }];
    expect(sspOfAssets([{ uuid: 'x', artifact: ssp }], [posture('x', 1, 2)]).get('S1')).toMatchObject({ uuid: 'x', implemented: 1 });
  });
  it('sums up a place, each asset once', () => {
    const a = build(asset('R1'), asset('S1', { locatedIn: 'R1' }), asset('S2', { locatedIn: 'R1' }), asset('A1', { runsOn: 'S1, S2' }));
    const states = new Map([['S1', posture('s', 1, 4)], ['A1', posture('a', 3, 6, { open: 2, overdue: 1 })]]);
    expect(sumOf(a.sites[0]!, states)).toMatchObject({ implemented: 4, total: 10, open: 2, overdue: 1, assets: 4, planned: 2 });
  });
});

describe('editing', () => {
  it('sets and removes a relation, and a connection wherever it was said', () => {
    const [n, s] = [asset('N1', { connectedTo: 'S1' }), asset('S1')];
    expect(withRelation([n, s], 'S1', 'runsOn', ['N1'])).toEqual([{ ...s, runsOn: 'N1' }]);
    expect(withRelation([n, { ...s, runsOn: 'N1' }], 'S1', 'runsOn', [])).toEqual([s]);
    // S1 is no longer connected: N1 said so.
    expect(withRelation([n, s], 'S1', 'connectedTo', [])).toEqual([{ ...n, connectedTo: undefined }]);
    expect(withRelation([n, s], 'S1', 'connectedTo', ['N1'])).toEqual([]);
  });
});

describe('data', () => {
  it('the kinds are the roots of BSI’s hierarchy', () => {
    const rows = parseTargetObjectCategoriesCsv(readFileSync('tests/data/bsi/target_object_categories.csv', 'utf-8'));
    expect(Object.keys(KIND_BY_CATEGORY).sort()).toEqual(rows.map((r) => r.uuid).sort());
    const kind = (title: string) => KIND_BY_CATEGORY[rows.find((r) => r.title === title)!.uuid];
    expect([kind('Serverräume'), kind('Webanwendungen'), kind('WLANs'), kind('Mitarbeitende'), kind('Dienstleistungen')]).toEqual(['site', 'application', 'network', 'people', 'service']);
    expect(kindResolver([{ uuid: 'x', title: 'X' }])({ ...asset('1'), assetType: 'x' })).toBe('other');
  });

  it('relations survive CSV, and an unknown one is reported', () => {
    const list = [asset('S1', { locatedIn: 'R1' }), asset('A1', { runsOn: 'S1, S2', usedBy: 'U1' })];
    expect(parseAssetsCsv(serializeAssetsCsv(list))).toMatchObject(list);
    expect(crossCheckAssets([list[0]!], [{ uuid: 't', title: 'T' }])).toEqual([{ code: 'asset-relation-unknown', params: { id: list[0]!.assetId, name: list[0]!.name, unknown: 'R1' } }]);
  });

  it('the example: two buildings and the sales offices, every system in a place, all relations known', () => {
    const a = buildArchitecture(example.assets as Asset[], kindResolver(example.assetTypes));
    expect(crossCheckAssets(example.assets as Asset[], example.assetTypes)).toEqual([]);
    expect(a.sites.map((s) => s.id)).toEqual(['GB002', 'R014', 'GB001']);
    expect(a.elsewhere.map((g) => g.kind)).toEqual(['people', 'network', 'service', 'application']);
    expect(dependentsOf(a, 'S007').has('A010')).toBe(true); // Active Directory on the virtual domain controller
  });

  it('is quick for a large organization', () => {
    const many = Array.from({ length: 5000 }, (_, i) => asset(i < 100 ? `R${i}` : i < 2000 ? `S${i}` : `A${i}`, i < 100 ? {} : i < 2000 ? { locatedIn: `R${i % 100}`, connectedTo: 'S100' } : { runsOn: `S${100 + (i % 1900)}` }));
    const start = performance.now();
    const a = build(...many);
    dependentsOf(a, 'R1');
    expect(performance.now() - start).toBeLessThan(400);
  });
});
