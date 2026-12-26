/**
 * Information as a target object of BSI (ADR-0108 §5–§7): one SSP for all information of the assets, data with an asset of its own apart, the
 * same uuid for an information type in every SSP; decisions about categories survive every kind of run.
 * Decision IDs: ADR-0001, ADR-0108, ADR-0056, ADR-0053. Covers TEST-INFO-01.
 */
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance, _resetComplianceForTests } from '@/data/complianceCheck';
import { _resetDbForTests } from '@/data/db';
import { applyBootstrapPlans, type ApplyMode } from '@/features/bootstrap/applyPlans';
import { findSspByCorrelationKey, INFORMATION_CORRELATION_KEY, ISMS_CORRELATION_KEY } from '@/features/bootstrap/bootstrapProvenance';
import { generateBsi } from '@/features/bootstrap/generateBsi';

import type { Asset, AssetType } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import { categoryDecisions, withCategoryDecision } from '@/models/categoryDecisions';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { DATA_CATEGORY, INFORMATION_CATEGORY, parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';

const categoryRows = parseTargetObjectCategoriesCsv(readFileSync(join(__dirname, '../data/bsi/target_object_categories.csv'), 'utf-8'));
const IT = '427da6dd-d744-4b2b-88b7-f0a695f21e14';
const assetTypes: AssetType[] = [
  { uuid: 'it', title: 'System', targetObjectCategoryUuid: IT },
  { uuid: 'data', title: 'Datenbestand', targetObjectCategoryUuid: DATA_CATEGORY },
];
const asset = (assetId: string, assetType: string, informationTypes: string, name = assetId, need = 'normal'): Asset => ({ assetId, name, assetType, description: '', securitySensitivityLevel: need, informationTypes });
const control = (id: string, category?: string) => ({ id, title: id, props: category ? [{ name: 'target_object_categories', value: category }] : [], parts: [{ id: `${id}_stm`, name: 'statement', prose: 'SOLLTE.' }] });
const catalog: Catalog = {
  uuid: '77777777-0000-4000-8000-000000000001',
  metadata: { title: 'GS', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-20T10:00:00Z' },
  controls: [control('G1'), control('D1', 'Daten'), control('I1', 'Informationen'), control('N1', 'Nutzende, Informationen'), control('S1', 'IT-Systeme'), control('E1', 'Outsourcing')],
} as unknown as Catalog;

const generate = (assets: Asset[], more: { catalog?: Catalog; defaultInformationTypes?: string } = {}) => generateBsi({ assets, assetTypes, categoryRows, catalog, ismsSystemName: 'ISMS', ...more });
const shared = (result: ReturnType<typeof generate>) => result.plans.find((p) => p.correlationKey === INFORMATION_CORRELATION_KEY);
const typesOf = (ssp: { systemCharacteristics: SystemSecurityPlan['systemCharacteristics'] }) => ssp.systemCharacteristics.systemInformation.informationTypes.map((x) => x.title);

describe('one SSP for the information of all assets', () => {
  const TWO = [asset('S1', 'it', 'Web, Personal'), asset('S2', 'it', 'Personal, Mail', 'S2', 'hoch')];

  it('has the controls of BSI for data and information, a profile of its own, and all information types', () => {
    const result = generate(TWO);
    const plan = shared(result)!;
    expect(plan.systemCharacteristics.systemName).toBe('Informationen und Daten');
    expect(plan.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual(['D1', 'I1', 'N1']);
    expect(typesOf(plan)).toEqual(['Mail', 'Personal', 'Web']);
    expect(plan.systemCharacteristics.securitySensitivityLevel).toBe('hoch');
    expect(plan.inventoryItems).toBeUndefined();
    const profile = result.profiles.find((p) => plan.baseline?.kind === 'generated' && p.correlationKey === plan.baseline.correlationKey)!;
    expect(profile).toMatchObject({ correlationKey: `category:${DATA_CATEGORY}`, title: 'GS — Daten', targetObjects: 'Daten' });
    expect(result.uncovered!.map((c) => c.title)).toEqual(['Outsourcing']);
    expect(result.covered).toContain(INFORMATION_CATEGORY);
  });

  it('no information types, no SSP: the categories stay without an asset', () => {
    const result = generate([asset('S1', 'it', '')]);
    expect(shared(result)).toBeUndefined();
    expect(result.uncovered!.map((c) => c.title).sort()).toEqual(['Daten', 'Informationen', 'Nutzende', 'Outsourcing']);
    expect(shared(generate([asset('S1', 'it', '')], { defaultInformationTypes: 'Office' }))).toBeDefined();
  });

  it('a catalog without controls for information gets none', () => {
    const result = generate(TWO, { catalog: { ...catalog, controls: [control('G1'), control('S1', 'IT-Systeme')] } as unknown as Catalog });
    expect(shared(result)).toBeUndefined();
    expect(result.profiles).toHaveLength(2);
  });

  it('data with an asset of its own has its own SSP over the same profile and is not in the shared one', () => {
    const result = generate([...TWO, asset('D1', 'data', '', 'personal')]);
    expect(typesOf(shared(result)!)).toEqual(['Mail', 'Web']);
    const own = result.plans.find((p) => p.correlationKey === 'asset:D1')!;
    expect(own.baseline).toEqual(shared(result)!.baseline);
    expect(result.profiles.filter((p) => p.correlationKey === `category:${DATA_CATEGORY}`)).toHaveLength(1);
    // The information types of a data asset are what it stands for.
    expect(typesOf(shared(generate([...TWO, asset('D1', 'data', 'Personal, Web')]))!)).toEqual(['Mail']);
    expect(shared(generate([...TWO, asset('D1', 'data', 'Personal, Web, Mail')]))).toBeUndefined();
  });
});

describe('in the workspace', () => {
  const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const stored = async (key: string) => findSspByCorrelationKey(await ssps().getAll(), key)!;
  const run = async (assets: Asset[], mode: ApplyMode = 'update') => {
    const { plans, profiles } = generate(assets);
    return applyBootstrapPlans(plans, { profiles, mode });
  };
  const S1 = asset('S1', 'it', 'Web, Personal');

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    _resetComplianceForTests();
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: catalog.uuid, type: 'catalog', origin: 'user', artifact: catalog });
  });

  it('is OSCAL-compliant, once, and an information type has the same uuid in every SSP', async () => {
    await run([S1]);
    await run([S1]);
    expect(await ssps().getAll()).toHaveLength(3);
    expect(await ArtifactRepository.forType<Profile>('profile').count()).toBe(3);
    const information = await stored(INFORMATION_CORRELATION_KEY);
    expect((await checkRecordCompliance(information)).issues.filter((i) => i.severity !== 'warning')).toEqual([]);
    const uuids = await Promise.all([INFORMATION_CORRELATION_KEY, ISMS_CORRELATION_KEY, 'asset:S1'].map(async (key) => (await stored(key)).artifact.systemCharacteristics.systemInformation.informationTypes.find((x) => x.title === 'Web')!.uuid));
    expect(uuids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5/);
    expect(new Set(uuids).size).toBe(1);
  });

  it('no uuid stands for two information types of one SSP, not even when only the case differs', async () => {
    await run([asset('S1', 'it', 'Web, web')]);
    const types = (await stored('asset:S1')).artifact.systemCharacteristics.systemInformation.informationTypes;
    expect(types).toHaveLength(2);
    expect(new Set(types.map((x) => x.uuid)).size).toBe(2);
  });

  it('an update gives older entries their uuid, keeps others, and does not bring back a renamed one', async () => {
    await run([S1]);
    const { uuid, artifact } = await stored('asset:S1');
    const own = '11111111-0000-4000-8000-000000000001';
    artifact.systemCharacteristics.systemInformation.informationTypes = [{ title: 'Web', description: 'Mine' }, { uuid: own, title: 'Personal', description: 'x' }];
    await ssps().update(uuid, artifact);
    await run([S1]);
    const after = (await stored('asset:S1')).artifact.systemCharacteristics.systemInformation.informationTypes;
    expect(after).toEqual([{ uuid: expect.stringMatching(/-5/) as string, title: 'Web', description: 'Mine' }, { uuid: own, title: 'Personal', description: 'x' }]);
    const next = (await stored('asset:S1')).artifact;
    next.systemCharacteristics.systemInformation.informationTypes[0]!.title = 'Website';
    await ssps().update(uuid, next);
    await run([S1]);
    expect(typesOf((await stored('asset:S1')).artifact)).toEqual(['Website', 'Personal']);
  });

  it('data that gets an asset leaves the shared SSP, unless somebody described it there', async () => {
    await run([S1]);
    const { uuid, artifact } = await stored(INFORMATION_CORRELATION_KEY);
    artifact.systemCharacteristics.systemInformation.informationTypes.find((x) => x.title === 'Web')!.description = 'Our pages';
    await ssps().update(uuid, artifact);
    await run([S1, asset('S2', 'it', 'Mail'), asset('D1', 'data', 'Personal, Web')]);
    expect(typesOf((await stored(INFORMATION_CORRELATION_KEY)).artifact).sort()).toEqual(['Mail', 'Web']);
  });

  it.each<ApplyMode>(['update', 'recreate'])('decisions about categories survive "%s"', async (mode) => {
    await run([S1]);
    const { uuid, artifact } = await stored(ISMS_CORRELATION_KEY);
    const decision = { uuid: '5f59b23c-8d18-4d5f-ad96-c02ffad10001', title: 'Outsourcing', reason: 'None.', day: '2026-12-26' };
    artifact.systemCharacteristics.props = withCategoryDecision(artifact.systemCharacteristics.props, decision);
    await ssps().update(uuid, artifact);
    await run([S1], mode);
    const isms = await stored(ISMS_CORRELATION_KEY);
    expect(categoryDecisions(isms.artifact.systemCharacteristics.props)).toEqual([decision]);
    expect((await checkRecordCompliance(isms)).issues.filter((i) => i.severity !== 'warning')).toEqual([]);
  });
});
