/**
 * SSP-bootstrap pure generation (ADR-0026): NIST-style (one SSP per "system" asset, all catalog
 * controls) and BSI-style (one ISMS SSP for untagged controls + one SSP per mapped asset, filtered
 * by target-object-category ancestor chain). Uses the target-object-category-tagged fixture
 * catalog (tests/data/catalog-target-object-categories.json) and small, real-UUID asset fixtures.
 * Covers TEST-BOOTSTRAP-01, TEST-TOC-04.
 */
import { describe, it, expect } from 'vitest';
import { inEnglish } from '../messageTexts';
import { generateNist } from '@/features/bootstrap/generateNist';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { ISMS_CORRELATION_KEY, assetCorrelationKey, getBootstrapSource } from '@/features/bootstrap/bootstrapProvenance';
import type { Asset, AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { StoredArtifact } from '@/data/db';
import catalogDoc from '../data/catalog-target-object-categories.json';

const catalog = catalogDoc.catalog as unknown as Catalog;

const CATEGORY_ROWS: TargetObjectCategory[] = [
  { title: 'Anwendungen', definition: '', typ: 'Anwendungen', category: 'Technisch', synonyms: '', parentUuid: undefined, uuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871' },
  { title: 'Webserver', definition: '', typ: 'Anwendungen', category: 'Technisch', synonyms: '', parentUuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871', uuid: 'b1411d0f-ffd1-45b7-837b-cd97ba4ed9e7' },
  { title: 'Webanwendungen', definition: '', typ: 'Anwendungen', category: 'Technisch', synonyms: '', parentUuid: 'b1411d0f-ffd1-45b7-837b-cd97ba4ed9e7', uuid: '36cb0d6b-2f90-43bc-b625-9870112cf847' },
  { title: 'IT-Systeme', definition: '', typ: 'IT-Systeme', category: 'Technisch', synonyms: '', parentUuid: undefined, uuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14' },
  { title: 'Hostsysteme', definition: '', typ: 'IT-Systeme', category: 'Technisch', synonyms: '', parentUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14', uuid: '19c946fc-e991-44ee-87c5-7bbe5d5aaf55' },
  { title: 'Endgeräte', definition: '', typ: 'IT-Systeme', category: 'Technisch', synonyms: '', parentUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14', uuid: '837781a4-7b47-4695-9545-a3310eac7a66' },
];

const ASSET_TYPES: AssetType[] = [
  { uuid: 'client-pc', title: 'Desktop-PC (Client)', targetObjectCategoryUuid: '837781a4-7b47-4695-9545-a3310eac7a66' }, // Endgeräte (IT-Systeme)
  { uuid: 'server', title: 'Server (Hostsystem)', targetObjectCategoryUuid: '19c946fc-e991-44ee-87c5-7bbe5d5aaf55' }, // Hostsysteme (IT-Systeme)
  { uuid: 'application-web', title: 'Webanwendung', targetObjectCategoryUuid: '36cb0d6b-2f90-43bc-b625-9870112cf847' }, // Webanwendungen (Anwendungen)
  { uuid: 'service-provider', title: 'Dienstleister', targetObjectCategoryUuid: '04d5e0fa-7b1a-48d5-b87c-1ee0060a4c2d' }, // Dienstleistungen (Einkäufe, no row -> unresolved)
];

const ASSETS: Asset[] = [
  { assetId: 'C001', name: 'Clients der Finanzbuchhaltung', assetType: 'client-pc', description: 'Desktop-PCs', securitySensitivityLevel: 'erhöht', informationTypes: 'Finanzdaten', ipv4Address: '10.10.1.11' },
  { assetId: 'S001', name: 'Domänen-Controller', assetType: 'server', description: 'AD-DC', securitySensitivityLevel: 'hoch', informationTypes: 'Identitätsdaten' },
  { assetId: 'A019', name: 'Webserver', assetType: 'application-web', description: 'Webserver-Software', securitySensitivityLevel: 'normal', informationTypes: 'Web-Inhalte' },
  { assetId: 'D001', name: 'Cloud-Provider', assetType: 'service-provider', description: 'Externer Dienstleister', securitySensitivityLevel: 'normal', informationTypes: '' },
];

// NIST-style picks a profile (ADR-0053 §2): an include-all profile over the fixture catalog.
const catalogRecord: StoredArtifact<Catalog> = {
  uuid: catalog.uuid, type: 'catalog', origin: 'user', createdAt: '', updatedAt: '', artifact: catalog,
};
const profileRecord: StoredArtifact<Profile> = {
  uuid: 'aaaaaaaa-0000-4000-8000-0000000000a1',
  type: 'profile',
  origin: 'user',
  createdAt: '',
  updatedAt: '',
  artifact: {
    uuid: 'aaaaaaaa-0000-4000-8000-0000000000a1',
    metadata: { title: 'All of Kernel', version: '1.0.0', oscalVersion: '1.2.3', lastModified: '2026-12-13T10:00:00Z' },
    imports: [{ href: `#${catalog.uuid}`, includeAll: {} }],
  },
};
const NIST_BASELINE = { profile: profileRecord, catalogs: [catalogRecord], profiles: [profileRecord] };

const ALL_CONTROL_IDS = ['APP.1.1.1', 'APP.1.1.2', 'SYS.1.1.1', 'ISMS.1.1.1'];

describe('generateNist', () => {
  it('creates one SSP per "system"-typed asset (mapped category Typ === IT-Systeme), all catalog controls', () => {
    const { plans, warnings } = generateNist({ assets: ASSETS, assetTypes: ASSET_TYPES, categoryRows: CATEGORY_ROWS, ...NIST_BASELINE });

    const systemNames = plans.map((p) => p.systemCharacteristics.systemName).sort();
    expect(systemNames).toEqual(['Clients der Finanzbuchhaltung', 'Domänen-Controller']);

    for (const plan of plans) {
      const ids = plan.controlImplementation.implementedRequirements.map((r) => r.controlId).sort();
      expect(ids).toEqual([...ALL_CONTROL_IDS].sort());
    }
    expect(warnings.map(inEnglish).some((w) => w.includes('D001'))).toBe(true); // unresolved category
  });

  it('tags each generated SSP with a correlation key for idempotent re-run', () => {
    const { plans } = generateNist({ assets: ASSETS, assetTypes: ASSET_TYPES, categoryRows: CATEGORY_ROWS, ...NIST_BASELINE });
    const c001 = plans.find((p) => p.systemCharacteristics.systemName === 'Clients der Finanzbuchhaltung');
    expect(c001?.correlationKey).toBe(assetCorrelationKey('C001'));
    expect(getBootstrapSource(c001?.systemCharacteristics.props)).toBe(assetCorrelationKey('C001'));
  });

  it('builds a single inventory-item per asset, with a fresh real uuid and asset-id/asset-type props (ADR-0031)', () => {
    const { plans } = generateNist({ assets: ASSETS, assetTypes: ASSET_TYPES, categoryRows: CATEGORY_ROWS, ...NIST_BASELINE });
    const c001 = plans.find((p) => p.systemCharacteristics.systemName === 'Clients der Finanzbuchhaltung');
    expect(c001?.inventoryItems).toHaveLength(1);
    const item = c001!.inventoryItems![0]!;
    expect(item.uuid).toMatch(/^[0-9a-f-]{36}$/i);
    expect(item.props).toEqual(
      expect.arrayContaining([
        { name: 'asset-id', value: 'C001' },
        { name: 'asset-type', value: 'Desktop-PC (Client)' }, // no oscalAssetType -> falls back to title
        { name: 'ipv4-address', value: '10.10.1.11' },
      ]),
    );
    // No fabricated props for fields the asset doesn't have.
    expect(item.props!.some((p) => p.name === 'mac-address')).toBe(false);
  });

  it('uses the NIST-aligned oscalAssetType for the asset-type prop when the asset type has one (ADR-0031)', () => {
    const alignedTypes: AssetType[] = [
      { uuid: 'network-router', title: 'Router', targetObjectCategoryUuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14', oscalAssetType: 'router' },
    ];
    const alignedAssets: Asset[] = [
      { assetId: 'N001', name: 'Internet-Router', assetType: 'network-router', description: '', securitySensitivityLevel: 'hoch', informationTypes: '' },
    ];
    const { plans } = generateNist({ assets: alignedAssets, assetTypes: alignedTypes, categoryRows: CATEGORY_ROWS, ...NIST_BASELINE });
    expect(plans[0]!.inventoryItems![0]!.props).toEqual(
      expect.arrayContaining([{ name: 'asset-type', value: 'router' }]),
    );
  });
});

describe('generateBsi', () => {
  it('always creates a single ISMS SSP with only the untagged controls', () => {
    const { plans } = generateBsi({
      assets: [],
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog,
      ismsSystemName: 'ISMS',
    });
    expect(plans).toHaveLength(1);
    expect(plans[0]!.correlationKey).toBe(ISMS_CORRELATION_KEY);
    expect(plans[0]!.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual([
      'ISMS.1.1.1',
    ]);
    // The ISMS-wide plan isn't itself an asset — no inventory-item (ADR-0031).
    expect(plans[0]!.inventoryItems).toBeUndefined();
  });

  it('creates one SSP per mapped asset, filtered to controls tagged with its category or an ancestor', () => {
    const { plans } = generateBsi({
      assets: ASSETS,
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog,
      ismsSystemName: 'ISMS',
    });

    const webserverPlan = plans.find((p) => p.correlationKey === assetCorrelationKey('A019'));
    expect(webserverPlan?.controlImplementation.implementedRequirements.map((r) => r.controlId).sort()).toEqual(
      ['APP.1.1.1', 'APP.1.1.2'], // Webanwendungen (direct) + Anwendungen (ancestor)
    );

    const serverPlan = plans.find((p) => p.correlationKey === assetCorrelationKey('S001'));
    expect(serverPlan?.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual([
      'SYS.1.1.1', // Hostsysteme only
    ]);
    expect(serverPlan?.inventoryItems).toHaveLength(1);
  });

  it('warns and skips assets whose mapped category is not in the loaded hierarchy', () => {
    const { plans, warnings } = generateBsi({
      assets: ASSETS,
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog,
      ismsSystemName: 'ISMS',
    });
    expect(plans.some((p) => p.correlationKey === assetCorrelationKey('D001'))).toBe(false);
    expect(warnings.map(inEnglish).some((w) => w.includes('D001'))).toBe(true);
  });

  // ADR-0039: BSI renamed "Endgeräte" -> "Mobile Endgeräte" in place. A workspace catalog adopted
  // before such a rename tags controls with a title the live hierarchy no longer has; those
  // controls can never match an asset, so say so instead of silently dropping them.
  it('warns (naming the titles) when catalog controls carry categories missing from the hierarchy', () => {
    const staleCatalog = {
      ...catalog,
      controls: [
        ...(catalog.controls ?? []),
        {
          id: 'SYS.2.1.1',
          title: 'Old-style tag',
          parts: [{ id: 'SYS.2.1.1_stm', name: 'statement', props: [{ name: 'target_object_categories', value: 'Clients' }] }],
        },
      ],
    } as Catalog;
    const { warnings } = generateBsi({
      assets: ASSETS,
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog: staleCatalog,
      ismsSystemName: 'ISMS',
    });
    expect(warnings.map(inEnglish).some((w) => w.includes('Clients') && /not in the current BSI/i.test(w))).toBe(true);
  });

  it('names the categories no asset has, with the controls that reach no system (ADR-0102 §3)', () => {
    const only = (...ids: string[]) => generateBsi({ assets: ASSETS.filter((a) => ids.includes(a.assetId)), assetTypes: ASSET_TYPES, categoryRows: CATEGORY_ROWS, catalog, ismsSystemName: 'ISMS' }).uncovered;
    expect(only('C001', 'S001', 'A019')).toEqual([]);
    const found = only('C001');
    expect(found!.map((c) => [c.title, c.controls.map((x) => x.id)])).toEqual([['Anwendungen', ['APP.1.1.2']], ['Hostsysteme', ['SYS.1.1.1']], ['Webanwendungen', ['APP.1.1.1']]]);
    // The ancestors of a category in use are covered with it.
    expect(only('A019')!.map((c) => c.title)).toEqual(['Hostsysteme']);
  });

  it('a control for several categories reaches a system when one of them has an asset', () => {
    const both = structuredClone(catalog);
    const tagged = JSON.stringify(both).replace('"value":"Webanwendungen"', '"value":"Webanwendungen, IT-Systeme"');
    const { uncovered } = generateBsi({ assets: ASSETS.filter((a) => a.assetId === 'C001'), assetTypes: ASSET_TYPES, categoryRows: CATEGORY_ROWS, catalog: JSON.parse(tagged) as Catalog, ismsSystemName: 'ISMS' });
    expect(uncovered!.map((c) => c.title)).toEqual(['Anwendungen', 'Hostsysteme']);
  });

  it('emits no unknown-category warning when every tag resolves', () => {
    const { warnings } = generateBsi({
      assets: ASSETS,
      assetTypes: ASSET_TYPES,
      categoryRows: CATEGORY_ROWS,
      catalog,
      ismsSystemName: 'ISMS',
    });
    expect(warnings.map(inEnglish).some((w) => /not in the current BSI/i.test(w))).toBe(false);
  });
});
