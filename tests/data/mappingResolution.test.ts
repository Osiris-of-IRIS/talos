/**
 * Mapping collections, read-only (ADR-0071): how a mapped control is found (id, alt-identifier, label;
 * only in the catalog the mapping names), what is shown when it is not, references that are never an
 * error, and the new store in an existing database.
 * Decision IDs: ADR-0001, ADR-0071, ADR-0067, ADR-0004. Covers TEST-MAP-01.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { referencesOf } from '@/data/artifactReferences';
import { buildCatalogIndex, type CatalogIndex } from '@/data/catalogResolution';
import { DB_NAME, getDb, _resetDbForTests, type StoredArtifact } from '@/data/db';
import { parseOscalUpload } from '@/data/fileIo';
import { resolveMappings } from '@/data/mappingResolution';
import { talosRuleFindings } from '@/data/talosRules';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { MappingCollection } from '@/models/mappingCollection';

const read = (name: string) =>
  parseOscalUpload(readFileSync(`tests/data/${name}`, 'utf-8')).record as StoredArtifact<MappingCollection>;

const control = (id: string, title: string, props: Record<string, string> = {}): Control => ({
  id,
  title,
  props: Object.entries(props).map(([name, value]) => ({ name, value })),
});
const uuid = (n: number) => `abcdabcd-0000-4000-8000-00000000000${n}`;

function catalog(documentId: string, controls: Control[]): StoredArtifact<Catalog> {
  const id = crypto.randomUUID();
  return {
    uuid: id,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid: id,
      metadata: { title: 'Kat', version: '1', oscalVersion: '1.2.3', documentIds: [{ identifier: documentId }] },
      controls,
    },
  };
}
const TARGET = '44444444-0000-4000-8000-0000000000f2';

/** The first target of the first map, after `item` was put there. */
function target(item: { idRef: string; type?: string; props?: { name: string; value: string }[] }, index: CatalogIndex) {
  const { artifact } = read('mapping-collection-minimal.json');
  artifact.mappings[0]!.maps[0]!.targets = [{ type: 'control', ...item }];
  return resolveMappings(artifact, index)[0]!.rows[0]!.targets[0]!;
}

describe('finding a mapped control', () => {
  const index = buildCatalogIndex([
    catalog(TARGET, [
      control('AC-1', 'By id'),
      control(`_${uuid(1)}`, 'By alt-identifier', { 'alt-identifier': uuid(1), label: 'X.1' }),
      control(`_${uuid(2)}`, 'By label', { label: 'OLD.1' }),
      control(`_${uuid(3)}`, 'Twin one', { label: 'TWIN' }),
      control(`_${uuid(4)}`, 'Twin two', { label: 'TWIN' }),
    ]),
  ]);

  it('by id first', () => {
    expect(target({ idRef: 'AC-1', props: [{ name: 'alt-identifier', value: uuid(1) }] }, index)).toMatchObject({
      foundBy: 'id',
      control: { title: 'By id' },
    });
  });

  it('then by alt-identifier, also when the old id is now the label of another control', () => {
    expect(target({ idRef: 'OLD.1', props: [{ name: 'alt-identifier', value: uuid(1).toUpperCase() }] }, index)).toMatchObject({
      foundBy: 'alt-identifier',
      name: 'X.1',
      control: { title: 'By alt-identifier' },
    });
  });

  it('then by label: of the reference, or the reference itself', () => {
    expect(target({ idRef: 'OLD.1' }, index)).toMatchObject({ foundBy: 'label', control: { title: 'By label' } });
    expect(target({ idRef: 'nope', props: [{ name: 'label', value: 'OLD.1' }] }, index)).toMatchObject({
      foundBy: 'label',
      control: { title: 'By label' },
    });
  });

  it('never guesses between two controls with one label', () => {
    expect(target({ idRef: 'TWIN' }, index).control).toBeUndefined();
  });

  it('a statement is not looked up as a control', () => {
    expect(target({ idRef: 'AC-1', type: 'statement' }, index)).toEqual({ idRef: 'AC-1', name: 'AC-1' });
  });

  it('only in the catalog the mapping names; else the label is shown, else the id', () => {
    const other = buildCatalogIndex([catalog(uuid(9), [control('AC-1', 'Of another catalog')])]);
    expect(target({ idRef: 'AC-1' }, other)).toEqual({ idRef: 'AC-1', name: 'AC-1', key: 'AC-1' });
    expect(target({ idRef: 'AC-1', props: [{ name: 'label', value: 'AC.1' }] }, other)).toEqual({ idRef: 'AC-1', name: 'AC.1', key: 'AC-1' });
  });
});

describe('resolveMappings', () => {
  it('names both sides, keeps the order, relationship and remarks, and lists what is not mapped', () => {
    const [m] = resolveMappings(read('mapping-collection-minimal.json').artifact, buildCatalogIndex([catalog(TARGET, [control('AC-1', 'A')])]));
    expect(m!.source).toEqual({ name: 'House rules' });
    expect(m!.target).toMatchObject({ name: 'Kat', kind: 'catalog', uuid: expect.any(String) });
    expect(m!.rows.map((r) => [r.sources[0]!.name, r.relationship, r.targets[0]!.name, r.remarks])).toEqual([
      ['H1', 'subset-of', 'AC-1', 'Only for servers.'],
      ['H2', 'equal-to', 'AC.9', undefined],
    ]);
    expect(m!.unmappedSources.map((x) => x.name)).toEqual(['H3', 'H4']);
    expect(m!.unmappedTargets).toEqual([]);
  });

  it("BSI's file names its catalogs by file name only: found when the catalog came from the library", () => {
    const { artifact } = read('bsi/iso27001-mapping-excerpt.json');
    const methodik = catalog(uuid(8), []);
    methodik.identity = {
      libraryPath: 'control_layer/Grundschutz++/sources/catalogs/Methodik-Grundschutz++/BSI-Methodik-Grundschutz++-catalog.json',
    } as StoredArtifact['identity'];
    const [first, second] = resolveMappings(artifact, buildCatalogIndex([methodik]));
    expect(first!.target.uuid).toBe(methodik.uuid);
    expect(second!.target).toEqual({ name: 'BSI-Stand-der-Technik-Kernel-catalog.json' });
  });
});

describe('files that look different', () => {
  const none = buildCatalogIndex([]);

  it('OSCAL allows a single mapping instead of a list', () => {
    const { artifact } = read('mapping-collection-minimal.json');
    const single = { ...artifact, mappings: artifact.mappings[0] } as unknown as MappingCollection;
    expect(resolveMappings(single, none)[0]!.rows).toHaveLength(2);
    const [source] = referencesOf('mappingCollection', single);
    expect(source).toMatchObject({ pointer: '/mappings/source-resource/href' });
    source!.set(single, '#new');
    expect(resolveMappings(single, none)[0]!.mapping.sourceResource.href).toBe('#new');
  });

  it('a file that is not compliant still opens', () => {
    const { artifact } = read('mapping-collection-minimal.json');
    const broken = { ...artifact, mappings: [{ uuid: 'x', maps: [{ uuid: 'y' }] }, { uuid: 'z' }] } as unknown as MappingCollection;
    expect(resolveMappings(broken, none).map((m) => m.rows.length)).toEqual([1, 0]);
    expect(referencesOf('mappingCollection', broken).map((r) => r.href)).toEqual(['', '']);
    expect(resolveMappings({ ...artifact, mappings: undefined } as unknown as MappingCollection, none)).toEqual([]);
  });
});

it('a catalog that cannot be found is a warning, never an error (PO 2026-12-22)', () => {
  const { artifact } = read('bsi/iso27001-mapping-excerpt.json');
  const findings = talosRuleFindings('mappingCollection', artifact, { documents: [] }).filter((f) => f.code.startsWith('reference'));
  // the source catalog once, though both mappings name it; the two targets are in the BSI library
  expect(findings.map((f) => [f.code, f.severity, f.pointer])).toEqual([
    ['reference-unresolved', 'warning', '/mapping-collection/mappings/0/source-resource/href'],
    ['reference-library', 'warning', '/mapping-collection/mappings/0/target-resource/href'],
    ['reference-library', 'warning', '/mapping-collection/mappings/1/target-resource/href'],
  ]);
});

describe('database', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });

  it('an existing workspace gets the store and keeps its documents', async () => {
    const old = await openDB(DB_NAME, 6, { upgrade: (db) => void db.createObjectStore('catalogs', { keyPath: 'uuid' }) });
    await old.put('catalogs', { uuid: 'kept' });
    old.close();
    const db = await getDb();
    expect(db.objectStoreNames).toContain('mappingCollections');
    expect(await db.get('catalogs', 'kept')).toBeDefined();
  });
});
