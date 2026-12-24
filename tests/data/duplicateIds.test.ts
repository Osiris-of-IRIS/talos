/**
 * Ids that occur twice in a document (ADR-0088): a warning, because a reference to one of them is ambiguous and the JSON schema
 * cannot see it. Decision IDs: ADR-0001, ADR-0088, ADR-0040. Covers TEST-TALOSRULE-03.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { getLibraryManifest } from '@/data/libraryManifest';
import { isResolvedCatalog } from '@/data/resolvedCatalog';
import { createBlankProfile } from '@/features/profiles/blank';
import type { Profile } from '@/models/profile';
import { duplicateIdFindings } from '@/data/duplicateIds';
import { _resetComplianceForTests, checkArtifactCompliance } from '@/data/complianceCheck';
import { parseOscalUpload } from '@/data/fileIo';
import type { Catalog } from '@/models/catalog';
import catalogJson from './catalog-minimal.json';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const found = (doc: unknown) => duplicateIdFindings(doc).map((f) => [f.code, f.pointer, f.params.id, f.params.count]);

describe('duplicateIdFindings', () => {
  it('names the second place once, however often the id occurs', () => {
    const doc = { 'component-definition': { uuid: B, components: [{ uuid: A }, { uuid: A }, { uuid: A }] } };
    expect(found(doc)).toEqual([['uuid-duplicate', '/component-definition/components/1/uuid', A, '3']]);
    expect(duplicateIdFindings(doc)[0]!.severity).toBe('warning');
  });

  it('compares uuids whatever the letter case, ids as they are', () => {
    expect(found({ x: { a: [{ uuid: A }, { uuid: A.toUpperCase() }] } })).toHaveLength(1);
    expect(found({ catalog: { controls: [{ id: 'AC-1' }, { id: 'ac-1' }] } })).toEqual([]);
  });

  it('sees controls, groups, parts, parameters and roles as one set of ids', () => {
    const doc = { catalog: { groups: [{ id: 'g', controls: [{ id: 'c', parts: [{ id: 'g', name: 'x' }], params: [{ id: 'p' }] }] }], metadata: { roles: [{ id: 'r' }] } } };
    expect(found(doc)).toEqual([['id-duplicate', '/catalog/groups/0/controls/0/parts/0/id', 'g', '2']]);
  });

  it('leaves alone what only refers to something, and ids that may repeat', () => {
    expect(
      found({
        'system-security-plan': {
          'system-characteristics': { 'system-ids': [{ id: '1', 'identifier-type': 'a' }, { id: '1', 'identifier-type': 'b' }] },
          'control-implementation': { 'implemented-requirements': [{ uuid: A, 'control-id': 'c' }, { uuid: B, 'control-id': 'c' }] },
          x: [{ 'component-uuid': A }, { 'component-uuid': A }],
        },
      }),
    ).toEqual([]);
  });

  it('is quick for a large document', () => {
    const controls = Array.from({ length: 20_000 }, (_, i) => ({ id: `c${i}`, parts: [{ id: `p${i}`, name: 's' }] }));
    const start = performance.now();
    expect(duplicateIdFindings({ catalog: { controls } })).toEqual([]);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('the compliance check', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    _resetComplianceForTests();
  });
  const catalogWithDuplicate = (documentId?: string) => {
    const catalog = structuredClone(parseOscalUpload<Catalog>(JSON.stringify(catalogJson)).record.artifact);
    catalog.controls = [{ id: 'dup-1', title: 'One' }, { id: 'dup-1', title: 'Two' }];
    if (documentId) catalog.metadata.documentIds = [{ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: documentId }];
    return catalog;
  };
  const duplicates = async (catalog: Catalog) => (await checkArtifactCompliance('catalog', catalog)).issues.filter((i) => i.code === 'id-duplicate');

  it('warns about a source catalog, which stays compliant', async () => {
    const catalog = catalogWithDuplicate();
    expect(await duplicates(catalog)).toMatchObject([{ severity: 'warning', source: 'talos', params: { id: 'dup-1', count: '2' } }]);
    expect((await checkArtifactCompliance('catalog', catalog)).status).toBe('compliant');
  });

  it('says nothing about a resolved catalog, where ids may repeat', async () => {
    expect(await duplicates(catalogWithDuplicate('ebe77c16-3ddc-42ce-8d53-eff5b6e23334'))).toEqual([]); // Grundschutz++
    const profile = createBlankProfile();
    const own = catalogWithDuplicate(profile.metadata.documentIds![0]!.identifier);
    expect(await duplicates(own)).toHaveLength(1);
    await ArtifactRepository.forType<Profile>('profile').create({ uuid: profile.uuid, type: 'profile', origin: 'user', artifact: profile });
    expect(await duplicates(own)).toEqual([]);
  });
});

describe('isResolvedCatalog', () => {
  it("tells BSI's published catalogs apart by their document-ids alone", () => {
    const catalogs = getLibraryManifest().entries.filter((e) => e.artifactType === 'catalog');
    const resolved = (e: (typeof catalogs)[number]) =>
      isResolvedCatalog({ title: '', version: '', oscalVersion: '', documentIds: e.documentIds?.map((identifier) => ({ identifier })) });
    expect(catalogs.length).toBeGreaterThan(5);
    for (const e of catalogs) expect(resolved(e), e.path).toBe(e.path.endsWith('-resolved_catalog.json'));
  });

  it("knows the library path and NIST's markers", () => {
    const md = { title: '', version: '', oscalVersion: '' };
    expect(isResolvedCatalog(md)).toBe(false);
    expect(isResolvedCatalog(md, { libraryPath: 'control_layer/X/X-resolved_catalog.json' })).toBe(true);
    expect(isResolvedCatalog({ ...md, links: [{ href: '#p', rel: 'source-profile' }] })).toBe(true);
    expect(isResolvedCatalog({ ...md, props: [{ name: 'resolution-tool', value: 'x' }] })).toBe(true);
  });
});
