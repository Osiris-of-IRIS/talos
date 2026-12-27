/**
 * What the index generator adds for the library page (ADR-0065): which library documents reference
 * which (through the shared resolver, ADR-0064), the PageRank over that graph, target groups and norms
 * in one spelling, remarks. Also pins the bundled result. Covers TEST-LIB-09.
 */
import { describe, it, expect } from 'vitest';
import { libraryReferenceGraph, pageRank, rankLibrary } from '../../tools/libraryRank';
import { documentDetailsFromOscal, documentMetaFromOscal } from '../../tools/libraryLayout.mjs';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { getLibraryManifest, type LibraryManifestEntry } from '@/data/libraryManifest';
import remarks from '@/data/library-remarks.json';

// adr_refs: ["ADR-0065", "ADR-0064", "ADR-0045"]

const graph = (o: Record<string, string[]>) => new Map(Object.entries(o).map(([k, v]) => [k, new Set(v)]));

describe('pageRank', () => {
  it('sums to 1 and ranks what is used more above what is used less', () => {
    const r = pageRank(graph({ a: ['c'], b: ['c', 'd'], c: [], d: [] }));
    expect([...r.values()].reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6);
    expect(r.get('c')!).toBeGreaterThan(r.get('d')!);
    expect(r.get('d')!).toBeGreaterThan(r.get('a')!);
  });

  it('an import by a highly ranked document is worth more', () => {
    // x is imported by hub (itself imported three times), y by a leaf.
    const r = pageRank(graph({ p: ['hub'], q: ['hub'], s: ['hub'], hub: ['x'], leaf: ['y'], x: [], y: [] }));
    expect(r.get('x')!).toBeGreaterThan(2 * r.get('y')!);
  });

  it('survives cycles, and an empty library', () => {
    const r = pageRank(graph({ a: ['b'], b: ['a'] }));
    expect(r.get('a')).toBeCloseTo(0.5, 6);
    expect(pageRank(new Map()).size).toBe(0);
  });
});

describe('libraryReferenceGraph', () => {
  const entry = (path: string, artifactType: string, o: Partial<LibraryManifestEntry> = {}): LibraryManifestEntry => ({ path, artifactType, title: path, category: '', sha: '', size: 1, ...o });
  const entries = [
    entry('c/K-catalog.json', 'catalog', { documentIds: ['k'] }),
    entry('c/G-resolved_catalog.json', 'catalog', { documentIds: ['g'], documentTitle: 'GS' }),
    entry('c/G-profile.json', 'profile', { documentIds: ['g'], documentTitle: 'GS' }),
    entry('i/A-component_definition.json', 'component-definition'),
    entry('m/M-mapping_collection.json', 'mapping-collection'),
  ];
  const res = (uuid: string, o: object) => ({ uuid, ...o });
  const docs = new Map<string, unknown>([
    ['c/K-catalog.json', { catalog: { metadata: {} } }],
    ['c/G-profile.json', { profile: { imports: [{ href: '#r' }, { href: '#r' }], 'back-matter': { resources: [res('r', { 'document-ids': [{ identifier: 'k' }] })] } } }],
    ['i/A-component_definition.json', { 'component-definition': {
      components: [{ 'control-implementations': [{ source: '#t' }, { source: '#f' }, { source: '#self' }, { source: '#gone' }] }],
      'back-matter': { resources: [res('t', { title: 'GS' }), res('f', { rlinks: [{ href: 'attachment:K-catalog.json' }] })] },
    } }],
    ['m/M-mapping_collection.json', { $schema: 'x', 'mapping-collection': { mappings: [{ 'source-resource': { href: 'https://example.org/iso' }, 'target-resource': { href: 'K-catalog.json' } }] } }],
  ]);

  it('follows profile imports, control sources and mappings, each target once; a shared document-id shares the vote', () => {
    const g = libraryReferenceGraph(entries, docs);
    expect([...g.get('c/G-profile.json')!]).toEqual(['c/K-catalog.json']);
    expect([...g.get('i/A-component_definition.json')!].sort()).toEqual(['c/G-profile.json', 'c/G-resolved_catalog.json', 'c/K-catalog.json']);
    expect([...g.get('m/M-mapping_collection.json')!]).toEqual(['c/K-catalog.json']);
    expect(g.get('c/G-resolved_catalog.json')!.size).toBe(0); // no document given
  });

  it('an ambiguous match between different documents gives no vote', () => {
    const other = [entry('x/1-catalog.json', 'catalog', { documentTitle: 'Same', documentIds: ['1'] }), entry('x/2-catalog.json', 'catalog', { documentTitle: 'Same', documentIds: ['2'] }), entry('x/P-profile.json', 'profile')];
    const g = libraryReferenceGraph(other, new Map([['x/P-profile.json', { profile: { imports: [{ href: '#r' }], 'back-matter': { resources: [res('r', { title: 'Same' })] } } }]]));
    expect(g.get('x/P-profile.json')!.size).toBe(0);
  });

  it('writes rank and use count on every entry', () => {
    const ranked = rankLibrary(entries, docs);
    expect(ranked.map((e) => e.usedBy)).toEqual([3, 1, 1, 0, 0]);
    expect(Math.max(...ranked.map((e) => e.rank!))).toBe(ranked[0]!.rank);
  });
});

describe('document details', () => {
  const doc = (props: { name: string; value: string }[], o = {}) => ({ profile: { uuid: 'u', metadata: { title: ' T ', props, ...o } } });
  it.each([
    [[{ name: 'scope_implements_norm', value: '§ 44 Abs. 1 BSIG' }], ['§ 44 Abs. 1 BSIG']],
    [[{ name: 'scope_implements_norm', value: '§ 44 Abs.1  BSIG' }], ['§ 44 Abs. 1 BSIG']],
    [[{ name: 'norm', value: 'Paragraph 44 Abs. 1 BSIG' }], ['§ 44 Abs. 1 BSIG']],
    [[{ name: 'scope-norm', value: 'ISO/IEC 27001:2022' }], ['ISO/IEC 27001:2022']],
  ])('norms in one spelling (%#)', (props, norms) => {
    expect(documentDetailsFromOscal(doc(props))).toEqual({ uuid: 'u', documentTitle: 'T', norms });
  });
  it('target groups, old names too, comma-separated values split, no duplicates', () => {
    const d = documentDetailsFromOscal(doc([{ name: 'scope_target_audience', value: 'Bundesbehörden, KRITIS' }, { name: 'target-audience', value: 'KRITIS' }]));
    expect(d.targetGroups).toEqual(['Bundesbehörden', 'KRITIS']);
  });
  it('`Keywords` is read like `keywords`, by the index and the app; writing leaves one form', () => {
    const props = [{ name: 'Keywords', value: 'AWS, Cloud' }];
    expect(documentMetaFromOscal(doc(props)).keywords).toEqual(['AWS', 'Cloud']);
    expect(getDocumentKeywords(props)).toEqual(['AWS', 'Cloud']);
    expect(withDocumentKeywords(props, ['AWS']).map((p) => p.name)).toEqual(['keywords']);
  });
});

describe('bundled index', () => {
  const { entries } = getLibraryManifest();
  it('ranks every entry; the Kernel, which nearly everything imports, first', () => {
    // Those of other publishers have none: a rank compares only within one library (ADR-0112).
    expect(entries.every((e) => (e.publisher ? e.rank === undefined : typeof e.rank === 'number') && typeof e.usedBy === 'number')).toBe(true);
    const top = [...entries].sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))[0]!;
    expect(top.path).toBe('control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json');
    expect(top.usedBy).toBeGreaterThanOrEqual(8);
  });
  it('has remarks for indexed paths only', () => {
    const paths = new Set(entries.map((e) => e.path));
    expect(Object.keys(remarks).length).toBeGreaterThan(15);
    expect(Object.keys(remarks).every((p) => paths.has(p))).toBe(true);
  });
});
