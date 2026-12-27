/**
 * Search, filters and order of the BSI library page (ADR-0065 §1, §3), pure. Covers TEST-LIB-10.
 */
import { describe, it, expect } from 'vitest';
import { facetValues, filterLibrary, remarksExcerpt, sortLibrary, type LibraryFilters } from '@/features/library/librarySearch';
import type { LibraryManifestEntry } from '@/data/libraryManifest';

// adr_refs: ["ADR-0065"]

const GS = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';
const e = (title: string, o: Partial<LibraryManifestEntry> = {}): LibraryManifestEntry => ({ path: title, artifactType: 'catalog', title, category: 'Anwenderkatalog', sha: '', size: 1, rank: 0.1, usedBy: 0, ...o });
const none: LibraryFilters = { query: '', publishers: new Set(), categories: new Set(), keywords: new Set(), targetGroups: new Set(), norms: new Set() };
const items = [
  e('Alpha', { documentTitle: 'Supply Chain', keywords: ['Cloud'], norms: ['N1'], targetGroups: ['KMU'] }),
  e('Beta', { category: 'Profil', artifactType: 'profile', keywords: ['Netz'], norms: ['N1'] }),
  e('Gamma', { category: 'Komponente', artifactType: 'component-definition', keywords: ['Cloud', 'Netz'], targetGroups: ['KRITIS'] }),
];
const remarks = { Gamma: 'Ein Text über Härtung von Servern.' };
const run = (f: Partial<LibraryFilters>, r: Record<string, string> = remarks) => {
  const out = filterLibrary(items, { ...none, ...f }, r);
  return { titles: out.visible.map((x) => x.title), other: out.otherTypes };
};

describe('filterLibrary', () => {
  it.each([
    ['supply', ['Alpha']],
    ['ALPHA chain', ['Alpha']],
    ['härtung', ['Gamma']],
    ['kritis', ['Gamma']],
    ['n1', ['Alpha', 'Beta']],
    ['gamma supply', []],
    ['', ['Alpha', 'Beta', 'Gamma']],
  ])('search "%s"', (query, titles) => expect(run({ query }).titles).toEqual(titles));

  it('without remarks loaded the other fields are still searched', () => {
    expect(run({ query: 'härtung' }, {}).titles).toEqual([]);
    expect(run({ query: 'cloud' }, {}).titles).toEqual(['Alpha', 'Gamma']);
  });

  it('values of one filter are alternatives, filters combine', () => {
    expect(run({ keywords: new Set(['Cloud', 'Netz']) }).titles).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(run({ keywords: new Set(['Netz']), norms: new Set(['N1']) }).titles).toEqual(['Beta']);
    expect(run({ targetGroups: new Set(['KMU', 'KRITIS']), keywords: new Set(['Netz']) }).titles).toEqual(['Gamma']);
  });

  it('counts matches the type filter hides', () => {
    expect(run({ query: 'n1', categories: new Set(['Anwenderkatalog']) })).toEqual({ titles: ['Alpha'], other: 1 });
  });

  it('counts matches of other publishers apart from other types; the publisher is searched too (ADR-0112)', () => {
    const all = [...items, e('Delta', { publisher: 'NIST', norms: ['N1'] }), e('Epsilon', { publisher: 'NIST', category: 'Profil', norms: ['N1'] })];
    const of = (f: Partial<LibraryFilters>) => filterLibrary(all, { ...none, ...f }, {});
    expect(of({ query: 'n1', publishers: new Set(['BSI']), categories: new Set(['Anwenderkatalog']) })).toMatchObject({ visible: [{ title: 'Alpha' }], otherTypes: 1, otherPublishers: 2 });
    expect(of({ publishers: new Set(['NIST']), categories: new Set(['Anwenderkatalog']) })).toMatchObject({ visible: [{ title: 'Delta' }], otherTypes: 1 });
    expect(of({ query: 'nist' }).visible).toHaveLength(2);
  });
});

describe('sortLibrary', () => {
  it('Grundschutz++ catalog first (not its profile), then rank, then user catalogs, components, the rest, by title', () => {
    const list = [
      e('Z map', { category: 'Mapping', artifactType: 'mapping-collection' }),
      e('GS profile', { artifactType: 'profile', category: 'Profil', documentIds: [GS] }),
      e('Comp', { artifactType: 'component-definition', category: 'Komponente' }),
      e('B'), e('A'),
      e('Kernel', { category: 'Quellkatalog', rank: 0.9 }),
      e('GS', { documentIds: [GS], rank: 0.01 }),
      e('No rank', { rank: undefined }),
    ];
    expect(sortLibrary(list).map((x) => x.title)).toEqual(['GS', 'Kernel', 'A', 'B', 'Comp', 'GS profile', 'Z map', 'No rank']);
    expect(list[0]!.title).toBe('Z map'); // input untouched
  });
});

it('facetValues lists each value once, sorted', () => {
  expect(facetValues(items, (x) => x.keywords)).toEqual(['Cloud', 'Netz']);
});

describe('remarksExcerpt', () => {
  const long = `${'a '.repeat(100)}Härtung ${'b '.repeat(100)}`;
  it('shows the passage of a word found only in the remarks', () => {
    const x = remarksExcerpt(items[2]!, long, 'härtung')!;
    expect(x).toContain('Härtung');
    expect(x.length).toBeLessThan(180);
    expect(x.startsWith('…') && x.endsWith('…')).toBe(true);
  });
  it('nothing when the other fields explain the match, or without a query', () => {
    expect(remarksExcerpt(items[2]!, 'gamma', 'gamma')).toBeUndefined();
    expect(remarksExcerpt(items[2]!, long, ' ')).toBeUndefined();
  });
});
