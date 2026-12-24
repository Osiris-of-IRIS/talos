/**
 * SSP groups made by the bootstrap assistant (ADR-0087): which groups a run plans, the same ones on every run, and never at the
 * expense of what the user decided. Decision IDs: ADR-0001, ADR-0087, ADR-0037, ADR-0053. Covers TEST-BOOTSTRAP-13.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { getSspGroupIds, setSspGroupIds } from '@/data/sspGroupMembership';
import { createSspGroup, deleteSspGroup, getAllSspGroups, updateSspGroup } from '@/data/sspGroupRepository';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { generateNist } from '@/features/bootstrap/generateNist';
import { generateSingleSystem } from '@/features/bootstrap/generateSingleSystem';
import { groupUuid } from '@/features/bootstrap/groupPlans';
import { buildAssetSystemCharacteristics, buildControlImplementationFromIds, type BootstrapSspPlan } from '@/features/bootstrap/planBuilders';
import { ISMS_CORRELATION_KEY, getBootstrapSource } from '@/features/bootstrap/bootstrapProvenance';
import { createBlankProfile } from '@/features/profiles/blank';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import type { Asset, AssetType } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';

const categoryRows = parseTargetObjectCategoriesCsv(readFileSync('tests/data/bsi/target_object_categories.csv', 'utf-8'));
const category = (title: string) => categoryRows.find((c) => c.title === title)!.uuid;
const assetTypes: AssetType[] = [
  { uuid: 'server', title: 'Server', targetObjectCategoryUuid: category('Hostsysteme') },
  { uuid: 'laptop', title: 'Laptop', targetObjectCategoryUuid: category('Mobile Endgeräte') },
  { uuid: 'room', title: 'Room', targetObjectCategoryUuid: category('Räume') },
];
const asset = (assetId: string, assetType: string): Asset => ({ assetId, assetType, name: assetId, description: '', securitySensitivityLevel: '', informationTypes: 'Data' });
const tagged = (id: string, value: string) => ({ id, title: id, props: [{ name: 'target_object_categories', value }] });
const catalog = {
  uuid: 'cccccccc-0000-4000-8000-000000000001',
  metadata: { title: 'Kernel', version: '1', oscalVersion: '1.2.3', lastModified: '2026-01-01T00:00:00Z' },
  controls: [{ id: 'I1', title: 'ISMS' }, tagged('C1', 'IT-Systeme'), tagged('C2', 'Standorte')],
} as Catalog;

const bsi = (assets: Asset[]) => generateBsi({ assets, assetTypes, categoryRows, catalog, ismsSystemName: 'ISMS' }).plans;
const titles = (plan: BootstrapSspPlan) => plan.groups?.map((g) => g.title);
const now = '2026-01-01T00:00:00Z';
const profile = createBlankProfile();
profile.metadata.title = 'Baseline';
const nist = (assets: Asset[]) =>
  generateNist({ assets, assetTypes, categoryRows, catalogs: [], profiles: [], profile: { uuid: profile.uuid, type: 'profile', origin: 'user', createdAt: now, updatedAt: now, artifact: profile } }).plans;

describe('planned groups', () => {
  it('BSI-style: the root category, and the asset type within it; the ISMS has none', () => {
    const plans = bsi([asset('S1', 'server'), asset('L1', 'laptop'), asset('R1', 'room')]);
    expect(Object.fromEntries(plans.map((p) => [p.correlationKey, titles(p)]))).toEqual({
      [ISMS_CORRELATION_KEY]: undefined,
      'asset:S1': ['IT-Systeme', 'Server'],
      'asset:L1': ['IT-Systeme', 'Laptop'],
      'asset:R1': ['Standorte', 'Room'],
    });
  });

  it('NIST-style: the profile, and the asset type within it', () => {
    expect(nist([asset('S1', 'server'), asset('L1', 'laptop')]).map(titles)).toEqual([['Baseline', 'Server'], ['Baseline', 'Laptop']]);
  });

  it('a single system leaves groups alone', () => {
    const [plan] = generateSingleSystem({ asset: asset('S1', 'server'), assetType: assetTypes[0], source: { type: 'catalog', catalog }, catalogs: [], profiles: [] }).plans;
    expect(plan!.groups).toBeUndefined();
  });

  it('the same group has the same uuid in every workspace, another one another', async () => {
    const [a, b, c] = await Promise.all([groupUuid('root:x'), groupUuid('root:x'), groupUuid('root:y')]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('applied groups', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });
  const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const ssp = async (id: string) => (await repo().getAll()).find((r) => getBootstrapSource(r.artifact.systemCharacteristics.props) === `asset:${id}`)!;
  const group = async (title: string) => (await getAllSspGroups()).find((g) => g.title === title)!;
  const groupsOf = async (id: string) => {
    const byUuid = new Map((await getAllSspGroups()).map((g) => [g.uuid, g.title]));
    return getSspGroupIds((await ssp(id)).artifact).map((uuid) => byUuid.get(uuid) ?? uuid).sort();
  };
  const edit = async (id: string, change: (ids: string[]) => string[]) => {
    const record = await ssp(id);
    const next = structuredClone(record.artifact);
    setSspGroupIds(next, change(getSspGroupIds(next)));
    await repo().update(record.uuid, next);
  };
  const plansFor = (...assets: Asset[]) => bsi(assets).filter((p) => p.groups).map((p) => ({ ...p, baseline: undefined }));

  it('creates each group once, nested, and puts the SSPs in', async () => {
    const result = await applyBootstrapPlans(plansFor(asset('S1', 'server'), asset('S2', 'server'), asset('L1', 'laptop')));
    expect(result.groupsCreated).toBe(3);
    expect((await group('Server')).parentGroupUuid).toBe((await group('IT-Systeme')).uuid);
    expect(await groupsOf('S1')).toEqual(['IT-Systeme', 'Server']);
    expect(await groupsOf('L1')).toEqual(['IT-Systeme', 'Laptop']);
  });

  it.each(['update', 'recreate'] as const)('a re-run (%s) adds nothing twice and keeps names, places and memberships of the user', async (mode) => {
    const plans = plansFor(asset('S1', 'server'));
    await applyBootstrapPlans(plans);
    await createSspGroup({ uuid: 'mine', title: 'Mine' });
    await updateSspGroup({ ...(await group('Server')), title: 'Our servers', parentGroupUuid: 'mine' });
    await edit('S1', (ids) => [...ids, 'mine']);

    const result = await applyBootstrapPlans(plans, { mode });
    expect(result.groupsCreated).toBe(0);
    expect(await getAllSspGroups()).toHaveLength(3);
    expect((await group('Our servers')).parentGroupUuid).toBe('mine');
    expect(await groupsOf('S1')).toEqual(['IT-Systeme', 'Mine', 'Our servers']);
  });

  it('moves an SSP whose asset has another type now, but not out of a group the user chose', async () => {
    await applyBootstrapPlans(plansFor(asset('S1', 'server'), asset('L1', 'laptop'), asset('R1', 'room')));
    const room = await group('Room');
    await edit('S1', (ids) => [...ids, room.uuid]);
    await applyBootstrapPlans(plansFor(asset('S1', 'laptop')));
    expect(await groupsOf('S1')).toEqual(['IT-Systeme', 'Laptop', 'Room']);
  });

  it('does not put an SSP back into a group the user took it out of', async () => {
    const plans = plansFor(asset('S1', 'server'));
    await applyBootstrapPlans(plans);
    const server = await group('Server');
    await edit('S1', (ids) => ids.filter((id) => id !== server.uuid));
    await applyBootstrapPlans(plans);
    await applyBootstrapPlans(plans);
    expect(await groupsOf('S1')).toEqual(['IT-Systeme']);
  });

  it('makes a deleted group again, with its members', async () => {
    const plans = plansFor(asset('S1', 'server'));
    await applyBootstrapPlans(plans);
    await deleteSspGroup((await group('Server')).uuid);
    expect((await applyBootstrapPlans(plans)).groupsCreated).toBe(1);
    expect(await groupsOf('S1')).toEqual(['IT-Systeme', 'Server']);
  });

  it('a plan without groups changes no membership', async () => {
    const [plan] = plansFor(asset('S1', 'server'));
    await applyBootstrapPlans([plan!]);
    await applyBootstrapPlans([{ correlationKey: 'asset:S1', systemCharacteristics: buildAssetSystemCharacteristics(asset('S1', 'server'), 'asset:S1'), controlImplementation: buildControlImplementationFromIds('x', ['C1']) }]);
    expect(await groupsOf('S1')).toEqual(['IT-Systeme', 'Server']);
  });
});
