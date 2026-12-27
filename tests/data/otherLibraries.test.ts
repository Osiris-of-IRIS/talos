/**
 * The documents of NIST and the Australian ISM in the library, and the same files uploaded by hand (ADR-0112): addresses, references between
 * the files, NIST's way to write the OSCAL version, and that BSI's rules are not for them. Decision IDs: ADR-0001, ADR-0112, ADR-0067, ADR-0007.
 * Covers TEST-LIB-13.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { isBsiLibraryPath, libraryRawUrl, OTHER_LIBRARIES, TALOS_CONFIG } from '@/config';
import { ArtifactRepository } from '@/data/artifactRepository';
import * as bsiRules from '@/data/bsiRules';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { _resetDbForTests } from '@/data/db';
import { importWithIdentity } from '@/data/identityImport';
import { adoptLibraryArtifact, loadLibraryArtifact } from '@/data/libraryLoader';
import { getLibraryManifest, publisherOf } from '@/data/libraryManifest';
import { candidateFromRecord, libraryPathOf, resolveReference } from '@/data/referenceResolution';
import { parseOscalUpload } from '@/data/fileIo';
import { useCatalogsStore } from '@/features/catalogs/store';
import type { Catalog } from '@/models/catalog';
import { checkImportOscalVersion } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import { OTHER_LIBRARIES as LISTED, rawAddress } from '../../tools/otherLibraries.mjs';

const others = getLibraryManifest().entries.filter((e) => e.publisher);
const CATALOG = 'nist/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json';
const LOW = 'nist/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_LOW-baseline_profile.json';
const metadata = (title: string, version = '1.2.3') => ({ title, version: '5.2.0', 'oscal-version': version, 'last-modified': '2026-10-22T10:00:00Z' });
const catalogFile = (version?: string) => JSON.stringify({ catalog: { uuid: '11111111-0000-4000-8000-000000000001', metadata: metadata('Electronic Version of SP 800-53', version), controls: [{ id: 'ac-1', title: 'Policy' }] } });
// As NIST writes it: no document-id, no title, a relative link for each format.
const profileFile = JSON.stringify({
  profile: {
    uuid: '11111111-0000-4000-8000-000000000002',
    metadata: metadata('LOW'),
    imports: [{ href: '#84cbf061-eb87-4ec1-8112-1f529232e907', 'include-all': {} }],
    'back-matter': {
      resources: [{ uuid: '84cbf061-eb87-4ec1-8112-1f529232e907', rlinks: ['xml', 'json'].map((x) => ({ href: `../../../../nist.gov/SP800-53/rev5/${x}/NIST_SP-800-53_rev5_catalog.${x}`, 'media-type': `application/oscal.catalog+${x}` })) }],
    },
  },
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  vi.restoreAllMocks();
});

describe('the index', () => {
  it('lists what the tool names, with publisher, license and a place on the host TALOS may already ask', () => {
    expect(others.map((e) => e.path)).toEqual(Object.values(LISTED).flatMap((l) => l.files.map(([path]) => path)));
    for (const e of others) {
      expect(isBsiLibraryPath(e.path)).toBe(false);
      expect(libraryRawUrl(e.path)).toMatch(/^https:\/\/raw\.githubusercontent\.com\//);
      expect(libraryPathOf(libraryRawUrl(e.path))).toBe(e.path);
      expect(OTHER_LIBRARIES[e.path.split('/')[0]!]).toMatchObject({ publisher: publisherOf(e), license: expect.stringMatching(/^CC/) });
    }
    expect(libraryRawUrl(CATALOG)).toBe(rawAddress(LISTED.nist, CATALOG));
  });

  it('BSI’s paths and addresses stay as they were', () => {
    for (const e of getLibraryManifest().entries.filter((x) => !x.publisher)) {
      expect(isBsiLibraryPath(e.path)).toBe(true);
      expect(libraryRawUrl(e.path).startsWith(TALOS_CONFIG.library.rawBase)).toBe(true);
      expect(libraryPathOf(libraryRawUrl(e.path))).toBe(e.path);
    }
  });
});

describe('references between the files', () => {
  it('the baseline finds its catalog in the library', () => {
    const { artifact } = parseOscalUpload<Profile>(profileFile).record;
    const r = resolveReference({ href: artifact.imports[0]!.href, backMatter: artifact.backMatter, baseLibraryPath: LOW }, { targetTypes: ['catalog', 'profile'], candidates: [], library: getLibraryManifest().entries });
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'library', entry: { path: CATALOG } } });
  });

  it('uploaded by hand, it finds the catalog by the name of the file; without the name it cannot', async () => {
    const { artifact } = parseOscalUpload<Profile>(profileFile).record;
    const find = async () => {
      const candidates = (await ArtifactRepository.forType<Catalog>('catalog').getAll()).map((r) => candidateFromRecord(r));
      return resolveReference({ href: artifact.imports[0]!.href, backMatter: artifact.backMatter }, { targetTypes: ['catalog', 'profile'], candidates }).status;
    };
    await useCatalogsStore.getState().importFromText(catalogFile());
    expect(await find()).toBe('unresolved');
    const uuid = (await ArtifactRepository.forType<Catalog>('catalog').getAll())[0]!.uuid;
    await ArtifactRepository.forType('catalog').delete(uuid);
    await useCatalogsStore.getState().importFromText(catalogFile(), undefined, 'NIST_SP-800-53_rev5_catalog.json');
    expect(await find()).toBe('resolved');
  });
});

describe('import', () => {
  it('"v1.2.3" is OSCAL 1.2.3; what is no version stays refused', () => {
    expect(checkImportOscalVersion('v1.2.3')).toEqual({ level: 'none' });
    expect(checkImportOscalVersion('V1.1.2').level).toBe('warning');
    expect(() => checkImportOscalVersion('v2.0.0')).toThrow(/Unsupported/);
    expect(() => checkImportOscalVersion('version 1')).toThrow(/Unrecognized/);
  });

  it('a catalog that writes it so can be adopted and is OSCAL-valid; BSI’s rules are not for it', async () => {
    const check = vi.spyOn(bsiRules, 'checkBsiRules');
    const entry = others.find((e) => e.path === CATALOG)!;
    const fetchImpl = vi.fn(async () => new Response(catalogFile('v1.2.3')));
    vi.stubGlobal('fetch', fetchImpl);
    const loaded = await loadLibraryArtifact(entry);
    expect(fetchImpl).toHaveBeenCalledWith(libraryRawUrl(CATALOG), expect.anything());
    const result = await adoptLibraryArtifact(loaded);
    expect(await result.bsiRules).toEqual({ status: 'not-applicable' });
    expect(check).toHaveBeenCalledWith(expect.anything(), { fromLibrary: false });
    const record = (await ArtifactRepository.forType<Catalog>('catalog').get(result.uuid!))!;
    expect(record.identity?.libraryPath).toBe(CATALOG);
    expect((await checkRecordCompliance(record)).status).toBe('compliant');
    vi.unstubAllGlobals();
  });

  it('an update keeps the name of the file', async () => {
    const load = (version: string, fileName?: string) => {
      const p = parseOscalUpload<Catalog>(catalogFile().replace('5.2.0', version));
      return importWithIdentity({ type: 'catalog', artifact: p.record.artifact, origin: 'imported', source: 'upload', fileName }, async () => 'update');
    };
    const { uuid } = await load('5.2.0', 'a.json');
    await load('5.3.0');
    expect((await ArtifactRepository.forType('catalog').get(uuid!))!.identity?.fileName).toBe('a.json');
  });
});
