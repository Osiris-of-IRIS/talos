/**
 * The list of BSI library documents that belongs to an environment (ADR-0081 §5): its file format, how an entry is found
 * (type and document-id: a catalog and its profile can share one), loading once per document, and failures that do not
 * stop the others. Decision IDs: ADR-0001, ADR-0081, ADR-0043. Covers TEST-ENV-01.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import exampleList from '@/data/examples/community-institute-library-documents.json';
import { isUnchangedLibraryRecord, libraryDocumentRef, libraryEntryOf, loadLibraryDocuments } from '@/data/libraryDocuments';
import { getLibraryManifest } from '@/data/libraryManifest';
import { parseLibraryDocumentList, serializeLibraryDocumentList } from '@/models/libraryDocumentList';
import type { Catalog } from '@/models/catalog';

const file = (name: string) => readFileSync(join(process.cwd(), 'tests/data', name), 'utf8');
const { entries } = getLibraryManifest();
const example = () => parseLibraryDocumentList(JSON.stringify(exampleList));

/** BSI's server: the files it has, anything else is 404. */
const server = (files: Record<string, string>) =>
  vi.fn(async (url: string) => {
    const name = Object.keys(files).find((n) => decodeURIComponent(url).endsWith(n));
    return name ? new Response(files[name]) : new Response('', { status: 404 });
  }) as unknown as typeof fetch;
const CATALOG = 'Grundschutz++-resolved_catalog.json';
const POLICY = 'Passwortrichtlinie-component_definition.json';
const some = { [CATALOG]: file('bsi/grundschutz-plusplus-community-institute-excerpt.json'), [POLICY]: file('bsi/passwortrichtlinie-component_definition.json') };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('the file', () => {
  it('names the four documents of the example, each in the library', () => {
    expect(example().map((d) => libraryEntryOf(d, entries)?.path)).toEqual([
      expect.stringContaining(CATALOG),
      expect.stringContaining(POLICY),
      expect.stringContaining('ISO27001-AnnexA-to-GS++'),
      expect.stringContaining('ITGS-to-GS++'),
    ]);
  });
  it('comes back as it was written', () => {
    expect(parseLibraryDocumentList(serializeLibraryDocumentList(example()))).toEqual(example());
  });
  it.each([
    ['no JSON', '{'],
    ['another file', '{"format":"other","version":1,"documents":[]}'],
    ['a newer version', '{"format":"talos-library-documents","version":2,"documents":[]}'],
    ['no list', '{"format":"talos-library-documents","version":1}'],
    ['an entry that names nothing', '{"format":"talos-library-documents","version":1,"documents":[{"type":"catalog","title":"x"}]}'],
    ['an unknown type', '{"format":"talos-library-documents","version":1,"documents":[{"type":"poem","title":"x","documentId":"y"}]}'],
  ])('is refused: %s', (_, text) => {
    expect(() => parseLibraryDocumentList(text)).toThrow();
  });
});

describe('libraryEntryOf', () => {
  it('tells a catalog from the profile with the same document-id', () => {
    const { documentId } = example()[0]!;
    const of = (type: 'catalog' | 'profile') => libraryEntryOf({ type, title: '', documentId }, entries)?.artifactType;
    expect([of('catalog'), of('profile')]).toEqual(['catalog', 'profile']);
  });
  it('falls back to the path for a document without an id', () => {
    const entry = entries.find((e) => !e.documentIds && e.artifactType === 'catalog')!;
    expect(libraryEntryOf(libraryDocumentRef('catalog', entry), entries)).toBe(entry);
  });
});

describe('loadLibraryDocuments', () => {
  it('loads what it can, says what is missing and reports its progress', async () => {
    const progress: number[] = [];
    const result = await loadLibraryDocuments(example(), { deps: { fetch: server(some) }, onProgress: (n) => progress.push(n) });
    expect(result.map((r) => r.outcome)).toEqual(['added', 'added', 'failed', 'failed']);
    expect(result[2]!.problem?.status).toBe(404);
    expect(progress).toEqual([1, 2, 3, 4]);
    const [catalog] = await ArtifactRepository.forType<Catalog>('catalog').getAll();
    expect(catalog!.uuid).toBe(result[0]!.uuid);
  });

  it('does not fetch or change what the workspace has, also in another version', async () => {
    const first = await loadLibraryDocuments(example().slice(0, 1), { deps: { fetch: server(some) } });
    const repo = ArtifactRepository.forType<Catalog>('catalog');
    const { artifact } = (await repo.get(first[0]!.uuid!))!;
    await repo.update(first[0]!.uuid!, { ...artifact, metadata: { ...artifact.metadata, title: 'Mine' } });
    const fetch = server(some);
    expect(await loadLibraryDocuments(example().slice(0, 1), { deps: { fetch } })).toMatchObject([{ outcome: 'present', uuid: first[0]!.uuid }]);
    expect(fetch).not.toHaveBeenCalled();
    expect((await repo.getAll()).map((r) => r.artifact.metadata.title)).toEqual(['Mine']);
  });

  it('reports a document the library no longer lists', async () => {
    const [result] = await loadLibraryDocuments([{ type: 'catalog', documentId: 'gone', title: 'Gone' }]);
    expect(result).toMatchObject({ outcome: 'failed', ref: { title: 'Gone' } });
  });
});

describe('isUnchangedLibraryRecord', () => {
  it('is true until the document is edited in TALOS', async () => {
    const uuid = (await loadLibraryDocuments(example().slice(1, 2), { deps: { fetch: server(some) } }))[0]!.uuid!;
    const repo = ArtifactRepository.forType('componentDefinition');
    expect(isUnchangedLibraryRecord((await repo.get(uuid))!)).toBe(true);
    await repo.update(uuid, (await repo.get(uuid))!.artifact);
    expect(isUnchangedLibraryRecord((await repo.get(uuid))!)).toBe(false);
  });
});
