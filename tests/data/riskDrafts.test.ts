/**
 * Where BSI asks for a risk analysis and none is there (ADR-0114; BSI 300-1, annex 3, 13, 32, 33), and the threats TALOS proposes for it: those
 * against the goals with a high need, first those whose controls are not met on the assets behind it. Decision IDs: ADR-0001, ADR-0114,
 * ADR-0110. Covers TEST-REG-03.
 */
import { describe, expect, it } from 'vitest';
import { assetsNotCovered, processesToAnalyse, proposedThreats, type ThreatFacts } from '@/data/riskDrafts';
import type { StoredArtifact } from '@/data/db';
import type { Asset, AssetType } from '@/models/asset';
import type { BusinessProcess } from '@/models/businessProcess';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import { stored } from './actionFixtures';

const asset = (assetId: string, over: Partial<Asset> = {}): Asset => ({ assetId, name: `Asset ${assetId}`, assetType: 't', description: '', securitySensitivityLevel: 'normal', informationTypes: '', ...over });
const TYPES: AssetType[] = [{ uuid: 't', title: 'Server', targetObjectCategoryUuid: 'c1' }, { uuid: 'n', title: 'Drone' }];
const process = (id: string, need: 'high' | 'normal', assets: string[] = []): BusinessProcess => ({ uuid: `u-${id}`, id, name: id, responsible: '', purpose: '', assets, informationTypes: [], needs: { availability: { need, reason: 'x' }, integrity: { need: 'normal', reason: '' } } });
let n = 0;
const ssp = (assetIds: string[], met: Record<string, 'implemented' | 'planned'>): StoredArtifact<SystemSecurityPlan> =>
  stored('systemSecurityPlan', {
    uuid: `ssp-${++n}`,
    metadata: { title: `SSP ${n}` },
    systemImplementation: { components: [], inventoryItems: assetIds.map((id) => ({ uuid: id, description: id, props: [{ name: 'asset-id', value: id }] })) },
    controlImplementation: { description: '', implementedRequirements: Object.entries(met).map(([controlId, state]) => ({ uuid: controlId, controlId, byComponents: [{ uuid: 'b', componentUuid: 'c', description: 'x', implementationStatus: { state } }] })) },
  } as unknown as SystemSecurityPlan);
const catalog = stored('catalog', {
  uuid: 'cat',
  metadata: { title: 'Kat' },
  controls: [['FIRE1', 'G 0.1'], ['FIRE2', 'G 0.1, G 0.25'], ['SPY', 'G 0.14'], ['WATER', 'G 0.3']].map(([id, value]) => ({ id, title: id, props: [{ name: 'threats', value }] })),
} as unknown as Catalog) as StoredArtifact<Catalog>;
const threat = (id: string) => ({ id, title: `T ${id}`, definition: '', uuid: id });
const facts = (over: Partial<ThreatFacts> = {}): ThreatFacts => ({ threats: ['G 0.1', 'G 0.3', 'G 0.14', 'G 0.25'].map(threat), catalogs: [catalog], ssps: [], assets: [], requirementsOf: () => undefined, failed: () => false, ...over });

describe('What needs an analysis (TEST-REG-03)', () => {
  it('each process with a high need, with the number of its risks; those without come first', () => {
    const processes = [process('P1', 'high'), process('P2', 'normal'), process('P3', 'high')];
    const subjects = [{ kind: 'process' as const, id: 'u-P1', name: '' }, { kind: 'asset' as const, id: 'u-P3', name: '' }];
    expect(processesToAnalyse(processes, subjects).map((p) => [p.process.id, p.goals, p.risks])).toEqual([['P3', ['availability'], 0], ['P1', ['availability'], 1]]);
  });

  it('assets without a category or without a requirement, unless they have a risk', () => {
    const assets = [asset('A1'), asset('A2', { assetType: 'n' }), asset('A3'), asset('A4', { assetType: 'n' })];
    const ssps = [ssp(['A1', 'A2'], { FIRE1: 'planned' }), ssp(['A3'], {})];
    expect(assetsNotCovered(assets, TYPES, ssps, [{ kind: 'asset', id: 'A4', name: '' }]).map((a) => [a.asset.assetId, a.why])).toEqual([['A2', 'category'], ['A3', 'requirements']]);
  });

  it('an asset that only has no system yet is not among them: the bootstrap assistant makes it one', () => {
    expect(assetsNotCovered([asset('A1'), asset('A2')], TYPES, [ssp(['A1'], { FIRE1: 'planned' })], [])).toEqual([]);
  });

  it('says nothing about categories where nobody uses them, nor before the first system', () => {
    const plain = TYPES.map(({ uuid, title }) => ({ uuid, title }));
    expect(assetsNotCovered([asset('A1'), asset('A2')], plain, [ssp(['A1'], { FIRE1: 'planned' }), ssp(['A2'], {})], []).map((a) => [a.asset.assetId, a.why])).toEqual([['A2', 'requirements']]);
    expect(assetsNotCovered([asset('A1')], plain, [], [])).toEqual([]);
  });
});

describe('The threats for it (TEST-REG-03)', () => {
  const assets = [asset('A1', { runsOn: 'S1' }), asset('S1', { locatedIn: 'R1' }), asset('R1'), asset('X')];
  it('are those against the goals, first the ones with unmet controls on the assets and what they stand on', () => {
    const ssps = [ssp(['R1'], { FIRE1: 'planned', FIRE2: 'implemented' }), ssp(['X'], { WATER: 'planned' })];
    const found = proposedThreats({ goals: ['availability'], assetIds: ['A1'] }, facts({ assets, ssps }));
    expect(found.map((f) => [f.id, f.goals, f.unmet, f.controls])).toEqual([['G 0.1', ['availability'], 1, 2], ['G 0.3', ['availability'], 0, 0], ['G 0.25', ['availability'], 0, 1]]);
  });

  it('a failed audit counts as unmet, and a control of two systems twice', () => {
    const ssps = [ssp(['A1'], { FIRE1: 'implemented' }), ssp(['S1'], { FIRE1: 'planned' })];
    const [fire] = proposedThreats({ goals: ['availability'], assetIds: ['A1'] }, facts({ assets, ssps, failed: (_, id) => id === 'FIRE1' }));
    expect(fire).toMatchObject({ id: 'G 0.1', unmet: 2, controls: 2 });
  });

  it('more unmet controls come before a lower number', () => {
    const found = proposedThreats({ goals: ['availability'], assetIds: ['A1'] }, facts({ assets, ssps: [ssp(['A1'], { FIRE1: 'implemented', FIRE2: 'implemented', WATER: 'planned' })] }));
    expect(found.map((f) => f.id)).toEqual(['G 0.3', 'G 0.1', 'G 0.25']);
  });

  it('for confidentiality are others', () => {
    expect(proposedThreats({ goals: ['confidentiality'], assetIds: [] }, facts()).map((f) => f.id)).toEqual(['G 0.14']);
  });

  it('are found for 100 systems with 100 controls in less than a second', () => {
    const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`C${i}`, 'planned' as const]));
    const big = stored('catalog', { uuid: 'big', metadata: { title: 'B' }, controls: Object.keys(many).map((id) => ({ id, title: id, props: [{ name: 'threats', value: 'G 0.1, G 0.25' }] })) } as unknown as Catalog) as StoredArtifact<Catalog>;
    const lots = Array.from({ length: 1000 }, (_, i) => asset(`L${i}`, i > 0 ? { runsOn: `L${i - 1}` } : {}));
    const ssps = Array.from({ length: 100 }, (_, i) => ssp([`L${i}`], many));
    const start = performance.now();
    expect(proposedThreats({ goals: ['availability'], assetIds: ['L999'] }, facts({ assets: lots, ssps, catalogs: [big] }))[0]).toMatchObject({ unmet: 10_000 });
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
