/**
 * Bootstrap baseline (ADR-0053 §1–§2, PO decision Q6 2026-11-16, Q1/Q5 2026-12-13): BSI-style
 * generates one profile per target-object category in use (plus one for the ISMS), and every
 * generated SSP names its baseline profile; NIST-style takes the controls of a picked profile.
 * Pure generators, no IndexedDB.
 * Single-System baseline (ADR-0054 §6): a catalog source gets a shared include-all profile.
 * Covers TEST-BOOTSTRAP-07, TEST-BOOTSTRAP-11.
 */
import { uniqueCatalogControls } from '@/features/bootstrap/planBuilders';
import { describe, it, expect } from 'vitest';
import { inEnglish } from '../messageTexts';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { generateNist } from '@/features/bootstrap/generateNist';
import { generateSingleSystem } from '@/features/bootstrap/generateSingleSystem';
import {
  ISMS_CORRELATION_KEY,
  assetCorrelationKey,
  catalogCorrelationKey,
  categoryCorrelationKey,
} from '@/features/bootstrap/bootstrapProvenance';
import type { Asset, AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { StoredArtifact } from '@/data/db';
import catalogDoc from '../data/catalog-target-object-categories.json';

// adr_refs: ["ADR-0053", "ADR-0026", "ADR-0032"]

const catalog = catalogDoc.catalog as unknown as Catalog;

const WEBANWENDUNGEN = '36cb0d6b-2f90-43bc-b625-9870112cf847';
const HOSTSYSTEME = '19c946fc-e991-44ee-87c5-7bbe5d5aaf55';
const ENDGERAETE = '837781a4-7b47-4695-9545-a3310eac7a66';

const CATEGORY_ROWS: TargetObjectCategory[] = [
  {
    title: 'Anwendungen',
    definition: '',
    typ: 'Anwendungen',
    category: 'Technisch',
    synonyms: '',
    parentUuid: undefined,
    uuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871',
  },
  {
    title: 'Webserver',
    definition: '',
    typ: 'Anwendungen',
    category: 'Technisch',
    synonyms: '',
    parentUuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871',
    uuid: 'b1411d0f-ffd1-45b7-837b-cd97ba4ed9e7',
  },
  {
    title: 'Webanwendungen',
    definition: '',
    typ: 'Anwendungen',
    category: 'Technisch',
    synonyms: '',
    parentUuid: 'b1411d0f-ffd1-45b7-837b-cd97ba4ed9e7',
    uuid: WEBANWENDUNGEN,
  },
  {
    title: 'IT-Systeme',
    definition: '',
    typ: 'IT-Systeme',
    category: 'Technisch',
    synonyms: '',
    parentUuid: undefined,
    uuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14',
  },
  {
    title: 'Hostsysteme',
    definition: '',
    typ: 'IT-Systeme',
    category: 'Technisch',
    synonyms: '',
    parentUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14',
    uuid: HOSTSYSTEME,
  },
  {
    title: 'Endgeräte',
    definition: '',
    typ: 'IT-Systeme',
    category: 'Technisch',
    synonyms: '',
    parentUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14',
    uuid: ENDGERAETE,
  },
];

const ASSET_TYPES: AssetType[] = [
  { uuid: 'server', title: 'Server', targetObjectCategoryUuid: HOSTSYSTEME },
  { uuid: 'application-web', title: 'Webanwendung', targetObjectCategoryUuid: WEBANWENDUNGEN },
  { uuid: 'client-pc', title: 'Desktop-PC', targetObjectCategoryUuid: ENDGERAETE },
];

const asset = (assetId: string, assetType: string): Asset => ({
  assetId,
  name: assetId,
  assetType,
  description: '',
  securitySensitivityLevel: 'normal',
  informationTypes: '',
});

const bsi = (assets: Asset[]) =>
  generateBsi({
    assets,
    assetTypes: ASSET_TYPES,
    categoryRows: CATEGORY_ROWS,
    catalog,
    ismsSystemName: 'ISMS',
  });

describe('BSI-style baseline profiles', () => {
  it('plans one profile per category in use plus the ISMS profile, shared by assets of the same category', () => {
    const { profiles } = bsi([
      asset('S001', 'server'),
      asset('S002', 'server'),
      asset('A019', 'application-web'),
    ]);
    expect(profiles.map((p) => p.correlationKey).sort()).toEqual(
      [
        ISMS_CORRELATION_KEY,
        categoryCorrelationKey(HOSTSYSTEME),
        categoryCorrelationKey(WEBANWENDUNGEN),
      ].sort(),
    );
    // Each names its category as target object; the ISMS has none (ADR-0088).
    expect(Object.fromEntries(profiles.map((p) => [p.correlationKey, p.targetObjects]))).toEqual({
      [ISMS_CORRELATION_KEY]: undefined,
      [categoryCorrelationKey(HOSTSYSTEME)]: 'Hostsysteme',
      [categoryCorrelationKey(WEBANWENDUNGEN)]: 'Webanwendungen',
    });
  });

  it('selects the same controls the SSP gets (category + ancestors), from the chosen catalog', () => {
    const { profiles } = bsi([asset('A019', 'application-web')]);
    const web = profiles.find((p) => p.correlationKey === categoryCorrelationKey(WEBANWENDUNGEN))!;
    expect(web.controlIds.sort()).toEqual(['APP.1.1.1', 'APP.1.1.2']);
    expect(web.catalogUuid).toBe(catalog.uuid);
    expect(web.catalogTitle).toBe(catalog.metadata.title);
    expect(web.title).toBe(`${catalog.metadata.title} — Webanwendungen`);

    const isms = profiles.find((p) => p.correlationKey === ISMS_CORRELATION_KEY)!;
    expect(isms.controlIds).toEqual(['ISMS.1.1.1']);
    expect(isms.title).toBe(`${catalog.metadata.title} — ISMS`);
  });

  it('points every SSP plan at its generated profile', () => {
    const { plans } = bsi([asset('S001', 'server'), asset('S002', 'server')]);
    const byKey = new Map(plans.map((p) => [p.correlationKey, p]));
    expect(byKey.get(ISMS_CORRELATION_KEY)!.baseline).toEqual({
      kind: 'generated',
      correlationKey: ISMS_CORRELATION_KEY,
    });
    for (const id of ['S001', 'S002']) {
      expect(byKey.get(assetCorrelationKey(id))!.baseline).toEqual({
        kind: 'generated',
        correlationKey: categoryCorrelationKey(HOSTSYSTEME),
      });
    }
  });

  it('skips an asset whose category selects no controls, with a warning, and plans no empty profile', () => {
    // No fixture control is tagged "Endgeräte" or its parent "IT-Systeme".
    const { plans, profiles, warnings } = bsi([asset('C001', 'client-pc')]);
    expect(plans.some((p) => p.correlationKey === assetCorrelationKey('C001'))).toBe(false);
    expect(profiles.some((p) => p.correlationKey === categoryCorrelationKey(ENDGERAETE))).toBe(
      false,
    );
    expect(warnings.map(inEnglish).some((w) => w.includes('C001') && w.includes('Endgeräte'))).toBe(true);
  });

  it('skips the ISMS SSP and profile when no control is untagged, with a warning', () => {
    const tagged: Catalog = {
      ...catalog,
      controls: [],
      groups: catalog.groups?.filter((g) => g.id !== 'ISMS'),
    };
    const { plans, profiles, warnings } = generateBsi({
      assets: [asset('S001', 'server')],
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog: tagged,
      ismsSystemName: 'ISMS',
    });
    expect(plans.map((p) => p.correlationKey)).toEqual([assetCorrelationKey('S001')]);
    expect(profiles.map((p) => p.correlationKey)).toEqual([categoryCorrelationKey(HOSTSYSTEME)]);
    expect(warnings.map(inEnglish).some((w) => w.includes('ISMS'))).toBe(true);
  });

  it('an asset type with two categories gets the controls of both, in a profile of its own (ADR-0026 §2a)', () => {
    const run = (type: AssetType) => generateBsi({ assets: [asset('S001', type.uuid)], assetTypes: [type], categoryRows: CATEGORY_ROWS, catalog, ismsSystemName: 'ISMS' });
    const controlsOf = (type: AssetType) => run(type).plans.find((p) => p.correlationKey === assetCorrelationKey('S001'))!.controlImplementation.implementedRequirements.map((r) => r.controlId);
    const host = { uuid: 'h', title: 'H', targetObjectCategoryUuid: HOSTSYSTEME };
    const web = { uuid: 'w', title: 'W', targetObjectCategoryUuid: WEBANWENDUNGEN };
    const both = { uuid: 'b', title: 'B', targetObjectCategoryUuid: HOSTSYSTEME, furtherCategoryUuids: WEBANWENDUNGEN };
    expect(new Set(controlsOf(both))).toEqual(new Set([...controlsOf(host), ...controlsOf(web)]));
    expect(controlsOf(both).length).toBeGreaterThan(controlsOf(host).length);
    const key = categoryCorrelationKey([HOSTSYSTEME, WEBANWENDUNGEN].sort().join('+'));
    expect(run(both).profiles.find((p) => p.correlationKey === key)).toMatchObject({ targetObjects: expect.stringContaining(', ') });
    expect(run({ ...both, furtherCategoryUuids: 'unknown' }).warnings.map((w) => w.code)).toContain('bootstrap-asset-no-category');
  });

  it('the ISMS has the highest protection need of its assets (ADR-0098 §2)', () => {
    const need = (...levels: string[]) =>
      bsi(levels.map((securitySensitivityLevel, i) => ({ ...asset(`S${i}`, 'server'), securitySensitivityLevel }))).plans.find((p) => p.correlationKey === ISMS_CORRELATION_KEY)!.systemCharacteristics
        .securitySensitivityLevel;
    expect(need('normal', 'erhöht', 'hoch')).toBe('hoch');
    expect(need('normal', 'erhöht')).toBe('erhöht');
    expect(need('', 'normal')).toBe('normal');
    expect(need('')).toBeUndefined();
  });

  it('never mentions decision-record ids in generated document text (ADR-0052)', () => {
    const { plans } = bsi([asset('S001', 'server')]);
    for (const p of plans) expect(p.controlImplementation.description).not.toMatch(/ADR-\d{4}/);
  });
});

describe('NIST-style baseline profile', () => {
  const catalogRecord: StoredArtifact<Catalog> = {
    uuid: catalog.uuid,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: catalog,
  };
  const tailored: StoredArtifact<Profile> = {
    uuid: 'bbbbbbbb-0000-4000-8000-0000000000b1',
    type: 'profile',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid: 'bbbbbbbb-0000-4000-8000-0000000000b1',
      metadata: {
        title: 'Host baseline',
        version: '1.0.0',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-13T10:00:00Z',
      },
      imports: [
        { href: `#${catalog.uuid}`, includeControls: [{ withIds: ['SYS.1.1.1', 'ISMS.1.1.1'] }] },
      ],
    },
  };

  it('gives each system asset the controls the picked profile resolves to, and names the profile as baseline', () => {
    const { plans, profiles } = generateNist({
      assets: [asset('S001', 'server'), asset('A019', 'application-web')],
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      profile: tailored,
      catalogs: [catalogRecord],
      profiles: [tailored],
    });
    expect(profiles).toEqual([]); // NIST-style never generates profiles
    expect(plans).toHaveLength(1); // only the IT-Systeme-typed asset
    expect(
      plans[0]!.controlImplementation.implementedRequirements.map((r) => r.controlId).sort(),
    ).toEqual(['ISMS.1.1.1', 'SYS.1.1.1']);
    expect(plans[0]!.baseline).toEqual({
      kind: 'profile',
      profileUuid: tailored.uuid,
      title: 'Host baseline',
    });
    expect(plans[0]!.controlImplementation.description).toContain('Host baseline');
  });

  it('warns when the picked profile resolves to no controls', () => {
    const empty: StoredArtifact<Profile> = {
      ...tailored,
      artifact: { ...tailored.artifact, imports: [{ href: '#missing', includeAll: {} }] },
    };
    const { warnings } = generateNist({
      assets: [asset('S001', 'server')],
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      profile: empty,
      catalogs: [catalogRecord],
      profiles: [empty],
    });
    expect(warnings.map(inEnglish).some((w) => w.includes('Host baseline'))).toBe(true);
  });
});

describe('Single-System baseline (ADR-0054 §6, PO Q5 2026-12-14)', () => {
  const asset1 = asset('S001', 'server');

  it('a catalog source plans one shared include-all profile per catalog, which the SSP imports', () => {
    const { plans, profiles } = generateSingleSystem({
      asset: asset1,
      assetType: ASSET_TYPES[0],
      source: { type: 'catalog', catalog, uuid: 'rec-catalog' },
      catalogs: [],
      profiles: [],
    });
    expect(profiles).toEqual([
      {
        correlationKey: catalogCorrelationKey('rec-catalog'),
        title: `${catalog.metadata.title} — all controls`,
        catalogUuid: 'rec-catalog',
        catalogTitle: catalog.metadata.title,
        controlIds: [],
        includeAll: true,
        // every catalog control, for the generated assessment objectives (ADR-0057 §4)
        assessmentControls: uniqueCatalogControls(catalog),
      },
    ]);
    expect(plans[0]!.baseline).toEqual({ kind: 'generated', correlationKey: catalogCorrelationKey('rec-catalog') });
  });

  it('the shared profile does not depend on the asset (a second system reuses it)', () => {
    const run = (id: string) =>
      generateSingleSystem({
        asset: asset(id, 'server'),
        assetType: ASSET_TYPES[0],
        source: { type: 'catalog', catalog, uuid: 'rec-catalog' },
        catalogs: [],
        profiles: [],
      }).profiles[0]!.correlationKey;
    expect(run('S001')).toBe(run('S002'));
  });

  it('a profile source is imported as it is; no profile is generated', () => {
    const picked: Profile = {
      uuid: 'p-root',
      metadata: { title: 'Picked', version: '1', oscalVersion: '1.2.3' },
      imports: [{ href: `#${catalog.uuid}`, includeAll: {} }],
    };
    const { plans, profiles } = generateSingleSystem({
      asset: asset1,
      assetType: ASSET_TYPES[0],
      source: { type: 'profile', profile: picked, uuid: 'rec-picked' },
      catalogs: [{ uuid: catalog.uuid, type: 'catalog', origin: 'user', createdAt: '', updatedAt: '', artifact: catalog }],
      profiles: [],
    });
    expect(profiles).toEqual([]);
    expect(plans[0]!.baseline).toEqual({ kind: 'profile', profileUuid: 'rec-picked', title: 'Picked' });
  });
});
