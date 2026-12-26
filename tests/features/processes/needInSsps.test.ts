/**
 * The protection need in SSPs, in the database, in a bootstrap run and in the example (ADR-0110 §1, §7).
 * Decision IDs: ADR-0001, ADR-0110, ADR-0053, ADR-0108. Covers TEST-NEED-03.
 */
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import { _resetDbForTests, DB_NAME, getDb } from '@/data/db';
import { buildEnvironmentZip, readEnvironmentZip, storeEnvironment } from '@/data/environment';
import { changeProcessData, loadProcessData, removeProcess, saveProcess, setImpact } from '@/data/processStore';
import { useAssetsStore } from '@/features/assets/store';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { withBootstrapSource } from '@/features/bootstrap/bootstrapProvenance';
import { buildAssetInventoryItem, buildAssetSystemCharacteristics, buildControlImplementation } from '@/features/bootstrap/planBuilders';
import { sspsWithOtherNeed, updateNeedInSsps } from '@/features/processes/needInSsps';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Asset } from '@/models/asset';
import { informationKey, missingIn, type BusinessProcess, type InformationRating } from '@/models/businessProcess';
import { needChanges } from '@/models/needInheritance';
import { withNeedInSsp } from '@/models/needInSsp';
import type { SystemSecurityPlan } from '@/models/ssp';

const asset = (over: Partial<Asset> = {}): Asset => ({ assetId: 'S1', name: 'Server', assetType: 't1', description: 'd', securitySensitivityLevel: 'normal', informationTypes: 'Customers', ...over });
const HIGH = asset({ securitySensitivityLevel: 'hoch', confidentiality: 'hoch', integrity: 'normal', availability: 'normal' });
const rating = (name: string, impact: InformationRating['impact']): InformationRating => ({ key: informationKey(name), name, impact });
const PROCESS: BusinessProcess = { uuid: 'u1', id: 'P1', name: 'Sales', responsible: 'R', purpose: 'P', assets: ['S1'], informationTypes: ['Customers'], needs: {} };

function ssp(assets: Asset[], types = ['Customers'], source?: string): SystemSecurityPlan {
  const blank = createBlankSsp();
  blank.metadata.title = 'System';
  blank.systemCharacteristics = { ...buildAssetSystemCharacteristics(assets[0] ?? asset(), source ?? 'asset:S1', types), systemIds: blank.systemCharacteristics.systemIds, securitySensitivityLevel: 'normal' };
  blank.systemCharacteristics.authorizationBoundary.description = 'b';
  if (assets.length > 0) blank.systemImplementation.inventoryItems = assets.map((a) => buildAssetInventoryItem(a, undefined));
  if (source) blank.systemCharacteristics.props = withBootstrapSource(undefined, source);
  return blank;
}
const facts = (assets: Asset[], ratings: InformationRating[] = []) => ({ assets: new Map(assets.map((a) => [a.assetId, a])), ratings: new Map(ratings.map((r) => [r.key, r])) });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('withNeedInSsp', () => {
  it('writes the need of the asset per goal, and its level', () => {
    const { systemCharacteristics: sc } = withNeedInSsp(ssp([asset()]), facts([HIGH]));
    expect(sc.securityImpactLevel).toEqual({ securityObjectiveConfidentiality: 'hoch', securityObjectiveIntegrity: 'normal', securityObjectiveAvailability: 'normal' });
    expect(sc.securitySensitivityLevel).toBe('hoch');
  });
  it('takes the highest of several assets', () => {
    const other = asset({ assetId: 'S2', confidentiality: 'normal', integrity: 'normal', availability: 'hoch' });
    expect(withNeedInSsp(ssp([asset(), other]), facts([HIGH, other])).systemCharacteristics.securityImpactLevel).toMatchObject({ securityObjectiveConfidentiality: 'hoch', securityObjectiveAvailability: 'hoch' });
  });
  it('says nothing about three goals when one is unknown, and changes nothing without a need', () => {
    const document = ssp([asset()]);
    expect(withNeedInSsp(document, facts([asset({ confidentiality: 'normal' })]))).toBe(document);
    expect(withNeedInSsp(document, facts([]))).toBe(document);
  });
  it('writes the impact of information types and keeps what somebody selected instead', () => {
    const document = ssp([asset()]);
    document.systemCharacteristics.systemInformation.informationTypes[0]!.integrityImpact = { base: 'fips-199-high', selected: 'fips-199-low', adjustmentJustification: 'j' };
    const next = withNeedInSsp(document, facts([], [rating('customers', { confidentiality: 'moderate', integrity: 'moderate' })])).systemCharacteristics;
    expect(next.systemInformation.informationTypes[0]).toMatchObject({ confidentialityImpact: { base: 'fips-199-moderate' }, integrityImpact: { base: 'fips-199-moderate', selected: 'fips-199-low', adjustmentJustification: 'j' } });
    expect(next.securityImpactLevel).toBeUndefined();
  });
  it('uses the highest FIPS 199 levels only without a need of the asset, and when all types are rated', () => {
    const document = ssp([asset()], ['Customers', 'Orders']);
    const customers = rating('Customers', { confidentiality: 'moderate', integrity: 'low', availability: 'low' });
    const orders = rating('Orders', { confidentiality: 'low', integrity: 'high', availability: 'low' });
    expect(withNeedInSsp(document, facts([], [customers])).systemCharacteristics.securityImpactLevel).toBeUndefined();
    expect(withNeedInSsp(document, facts([], [customers, orders])).systemCharacteristics.securityImpactLevel).toEqual({ securityObjectiveConfidentiality: 'fips-199-moderate', securityObjectiveIntegrity: 'fips-199-high', securityObjectiveAvailability: 'fips-199-low' });
    expect(withNeedInSsp(document, facts([HIGH], [customers, orders])).systemCharacteristics.securityImpactLevel!.securityObjectiveIntegrity).toBe('normal');
  });
  it.each(['isms', 'information'])('raises the level of the SSP of all (%s), and never lowers it', (source) => {
    const all = ssp([], ['Customers'], source);
    expect(withNeedInSsp(all, facts([HIGH])).systemCharacteristics.securitySensitivityLevel).toBe('hoch');
    all.systemCharacteristics.securitySensitivityLevel = 'erhöht';
    expect(withNeedInSsp(all, facts([asset()]))).toBe(all);
    expect(withNeedInSsp(all, facts([HIGH]))).toBe(all);
    const other = ssp([], ['Customers'], 'single-system');
    expect(withNeedInSsp(other, facts([HIGH]))).toBe(other);
  });
  it('is a fixed point, and still valid OSCAL', async () => {
    const known = facts([HIGH], [rating('Customers', { confidentiality: 'high', integrity: 'low', availability: 'low' })]);
    const next = withNeedInSsp(ssp([asset()]), known);
    expect(withNeedInSsp(next, known)).toBe(next);
    const { issues } = await checkArtifactCompliance('systemSecurityPlan', next);
    expect(issues.filter((i) => /impact|sensitivity/.test(i.path.join('/')))).toEqual([]);
  });
});

describe('stored SSPs', () => {
  const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  it('are named when they say something else, and updated as one new version each', async () => {
    const [one, other] = [ssp([asset()]), ssp([asset({ assetId: 'S9' })], ['X'])];
    for (const artifact of [one, other]) await repo().create({ uuid: artifact.uuid, type: 'systemSecurityPlan', origin: 'user', artifact });
    await useAssetsStore.getState().saveAssets([HIGH]);
    expect((await sspsWithOtherNeed()).map((s) => s.uuid)).toEqual([one.uuid]);
    expect(await updateNeedInSsps()).toBe(1);
    expect((await repo().get(one.uuid))!.artifact.systemCharacteristics.securitySensitivityLevel).toBe('hoch');
    expect((await repo().get(other.uuid))!.artifact).toEqual(other);
    expect(await sspsWithOtherNeed()).toEqual([]);
  });
  it('get it from a bootstrap run too, new and existing ones', async () => {
    await useAssetsStore.getState().saveAssets([HIGH]);
    await setImpact('Customers', 'confidentiality', 'high');
    const plan = { correlationKey: 'asset:S1', systemCharacteristics: buildAssetSystemCharacteristics(HIGH, 'asset:S1'), controlImplementation: buildControlImplementation('d', []), inventoryItems: [buildAssetInventoryItem(HIGH, undefined)] };
    for (const mode of ['update', 'update', 'recreate'] as const) {
      await applyBootstrapPlans([plan], { mode });
      const [stored] = await repo().getAll();
      expect(stored!.artifact.systemCharacteristics.securityImpactLevel!.securityObjectiveConfidentiality).toBe('hoch');
      expect(stored!.artifact.systemCharacteristics.systemInformation.informationTypes[0]!.confidentialityImpact).toEqual({ base: 'fips-199-high' });
    }
  });
});

describe('the store', () => {
  it('saves, changes and removes a process; an id is used once', async () => {
    await saveProcess(PROCESS);
    await saveProcess({ ...PROCESS, name: 'Selling' });
    expect((await loadProcessData()).processes).toEqual([{ ...PROCESS, name: 'Selling' }]);
    await expect(saveProcess({ ...PROCESS, uuid: 'u2' })).rejects.toMatchObject({ code: 'process-id-twice' });
    await removeProcess('u1');
    expect((await loadProcessData()).processes).toEqual([]);
  });
  it('forgets a rating without any level', async () => {
    await setImpact('Customers', 'confidentiality', 'high');
    await setImpact('customers', 'confidentiality', undefined);
    expect((await loadProcessData()).ratings).toEqual([]);
  });
  it('is added to a database of the release before, which keeps its content', async () => {
    const old = await openDB(DB_NAME, 7, { upgrade: (db) => void db.createObjectStore('assets', { keyPath: 'assetId' }) });
    await old.put('assets', asset());
    old.close();
    expect(await (await getDb()).getAll('assets')).toHaveLength(1);
    expect(await loadProcessData()).toEqual({ processes: [], ratings: [] });
  });
  it('is part of the environment file; an older file has none', async () => {
    await saveProcess(PROCESS);
    await setImpact('Customers', 'confidentiality', 'high');
    const environment = readEnvironmentZip((await buildEnvironmentZip()).bytes);
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    await storeEnvironment({ ...environment, processes: { processes: [], ratings: [] } });
    expect((await loadProcessData()).processes).toEqual([]);
    await storeEnvironment(environment);
    expect(await loadProcessData()).toEqual({ processes: [PROCESS], ratings: [rating('Customers', { confidentiality: 'high' })] });
  });
});

describe('the example', () => {
  it('brings complete processes about assets and information types it has, and something to pass on', async () => {
    const { workspace } = await useAssetsStore.getState().loadExample('merge');
    const { processes, ratings } = await loadProcessData();
    expect(processes.length).toBeGreaterThanOrEqual(5);
    expect(processes.flatMap(missingIn)).toEqual([]);
    const ids = new Set(workspace.assets.map((a) => a.assetId));
    expect(processes.flatMap((p) => p.assets).filter((id) => !ids.has(id))).toEqual([]);
    const types = new Set(workspace.assets.flatMap((a) => a.informationTypes.split(', ')));
    expect([...processes.flatMap((p) => p.informationTypes), ...ratings.map((r) => r.name)].filter((name) => !types.has(name))).toEqual([]);
    expect(needChanges(workspace.assets, processes).some((c) => c.kind === 'raise')).toBe(true);
  });
  it('leaves one’s own process when merged, and is alone after "Replace"', async () => {
    await saveProcess({ ...PROCESS, id: 'OWN' });
    await useAssetsStore.getState().loadExample('merge');
    expect((await loadProcessData()).processes.map((p) => p.id)).toContain('OWN');
    await useAssetsStore.getState().loadExample('replace');
    expect((await loadProcessData()).processes.map((p) => p.id)).not.toContain('OWN');
  });
});

it('keeps two changes made at the same time', async () => {
  await Promise.all(['a', 'b'].map((id) => changeProcessData((d) => ({ ...d, processes: [...d.processes, { ...PROCESS, uuid: id, id }] }))));
  expect((await loadProcessData()).processes).toHaveLength(2);
});
