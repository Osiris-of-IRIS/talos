/**
 * Withdrawn controls are left out of new selections and never dropped from existing ones (ADR-0055,
 * amendment 2026-12-22): pickers, generators, bootstrap re-runs. Covers TEST-WITHDRAWN-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { inEnglish } from '../messageTexts';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { allControlIdOptions, buildCatalogIndex, controlIdOptionsForSource, indexCatalogControls } from '@/data/catalogResolution';
import { resolveProfileControlIds } from '@/data/profileImportResolution';
import { matchedControlIds } from '@/features/profiles/TargetObjectPicker';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { generateNist } from '@/features/bootstrap/generateNist';
import { generateSingleSystem } from '@/features/bootstrap/generateSingleSystem';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Asset, AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';

// adr_refs: ["ADR-0055", "ADR-0053"]

const CAT = 'cccccccc-0000-4000-8000-0000000000aa';
const metadata = { title: 'Cat', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z' };
const control = (id: string, withdrawn: boolean, category?: string): Control => ({
  id,
  title: id,
  props: [
    ...(withdrawn ? [{ name: 'status', value: 'withdrawn' }] : []),
    ...(category ? [{ name: 'target_object_categories', value: category }] : []),
  ],
});
/** I* have no category (ISMS), S* belong to servers; `gone` lists the withdrawn ones. */
const catalogWith = (gone: string[]): Catalog => ({
  uuid: CAT,
  metadata,
  controls: [
    ...['I1', 'I2', 'I3'].map((id) => control(id, gone.includes(id))),
    ...['S1', 'S2', 'S3'].map((id) => control(id, gone.includes(id), 'Server')),
  ],
});
const stored = (catalog: Catalog) => ({ uuid: CAT, type: 'catalog', origin: 'user', artifact: catalog }) as StoredArtifact<Catalog>;
const all: Profile = { uuid: 'dddddddd-0000-4000-8000-0000000000aa', metadata, imports: [{ href: `#${CAT}`, includeAll: {} }] };
const profileRecord = { uuid: all.uuid, type: 'profile', origin: 'user', artifact: all } as StoredArtifact<Profile>;

const asset: Asset = { assetId: 'A1', name: 'Host', assetType: 'srv', description: 'd', informationTypes: 'x' } as Asset;
const assetTypes = [{ uuid: 'srv', title: 'Srv', targetObjectCategoryUuid: 'k1' }] as unknown as AssetType[];
const categoryRows: TargetObjectCategory[] = [{ uuid: 'k1', title: 'Server', parentUuid: undefined, definition: '', typ: 'IT-Systeme', category: '', synonyms: '' }];
const bsi = (gone: string[]) => generateBsi({ assets: [asset], assetTypes, categoryRows, catalog: catalogWith(gone), ismsSystemName: 'ISMS' });
const idsOf = (ci: { implementedRequirements: { controlId: string }[] }) => ci.implementedRequirements.map((r) => r.controlId).sort();

describe('new selections', () => {
  const index = buildCatalogIndex([stored(catalogWith(['S2']))]);

  it('control pickers do not offer a withdrawn control', () => {
    expect(controlIdOptionsForSource(index, `#${CAT}`).map((o) => o.value)).not.toContain('S2');
    expect(allControlIdOptions(index).map((o) => o.value)).toEqual(['I1', 'I2', 'I3', 'S1', 'S3']);
  });

  it('the target-object selection leaves it out', () => {
    expect(matchedControlIds(indexCatalogControls(catalogWith(['S2'])), new Set(['Server']), false)).toEqual(['S1', 'S3']);
  });

  it('a profile with all controls still contains it, and says which are withdrawn', () => {
    const r = resolveProfileControlIds(all, [stored(catalogWith(['S2']))], []);
    expect(r.controlIds).toContain('S2');
    expect(r.withdrawnIds).toEqual(['S2']);
  });

  it('BSI-style: neither profiles nor SSPs get it; one warning with the count', () => {
    const { plans, profiles, warnings } = bsi(['I2', 'S2']);
    expect(plans.map((p) => idsOf(p.controlImplementation))).toEqual([['I1', 'I3'], ['S1', 'S3']]);
    expect(profiles.map((p) => p.controlIds)).toEqual([['I1', 'I3'], ['S1', 'S3']]);
    expect(profiles.flatMap((p) => p.assessmentControls ?? []).map((c) => c.id)).not.toContain('S2');
    expect(warnings.map(inEnglish).filter((w) => /2 withdrawn/.test(w))).toHaveLength(1);
    expect(bsi([]).warnings.map(inEnglish).filter((w) => /withdrawn/.test(w))).toEqual([]);
  });

  it('BSI-style: a category with only withdrawn controls gets no profile that selects nothing', () => {
    const { profiles, plans } = bsi(['S1', 'S2', 'S3']);
    expect(profiles).toHaveLength(1);
    expect(plans).toHaveLength(1);
  });

  it('NIST-style and Single System (catalog or profile) leave it out of the SSP', () => {
    const catalogs = [stored(catalogWith(['S2']))];
    const results = [
      generateNist({ assets: [asset], assetTypes, categoryRows, profile: profileRecord, catalogs, profiles: [profileRecord] }),
      generateSingleSystem({ asset, assetType: assetTypes[0], source: { type: 'catalog', catalog: catalogs[0]!.artifact }, catalogs, profiles: [] }),
      generateSingleSystem({ asset, assetType: assetTypes[0], source: { type: 'profile', profile: all }, catalogs, profiles: [] }),
    ];
    for (const r of results) {
      expect(idsOf(r.plans[0]!.controlImplementation)).toEqual(['I1', 'I2', 'I3', 'S1', 'S3']);
      expect(r.warnings.map(inEnglish).some((w) => /1 withdrawn/.test(w))).toBe(true);
    }
  });
});

describe('bootstrap re-run after BSI withdrew a control', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });
  const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
  const profiles = () => ArtifactRepository.forType<Profile>('profile').getAll();
  const run = (gone: string[], mode: 'update' | 'recreate' = 'update') => {
    const g = bsi(gone);
    return applyBootstrapPlans(g.plans, { profiles: g.profiles, mode });
  };
  const host = async () => (await ssps()).find((s) => s.artifact.metadata.title === 'Host')!.artifact;
  const hostSelection = async () =>
    (await profiles()).find((p) => p.artifact.metadata.title.includes('Server'))!.artifact.imports[0]!.includeControls![0]!.withIds;

  it('update keeps the empty requirement and the profile’s selection, and does not call it hand-written', async () => {
    await run([]);
    const before = (await host()).controlImplementation.implementedRequirements.find((r) => r.controlId === 'S2')!;
    const result = await run(['S2']);
    const after = (await host()).controlImplementation.implementedRequirements;
    expect(after.find((r) => r.controlId === 'S2')).toEqual(before);
    expect((await hostSelection())!.slice().sort()).toEqual(['S1', 'S2', 'S3']);
    expect(result.keptControls).toBe(0);
  });

  it('does not add one that was never selected', async () => {
    await run(['S2']);
    await run(['S2', 'S3']);
    expect(idsOf((await host()).controlImplementation)).toEqual(['S1', 'S3']);
    expect(await hostSelection()).toEqual(['S1', 'S3']);
  });

  it('recreate starts the SSP afresh, without it', async () => {
    await run([]);
    await run(['S2'], 'recreate');
    expect(idsOf((await host()).controlImplementation)).toEqual(['S1', 'S3']);
  });
});
