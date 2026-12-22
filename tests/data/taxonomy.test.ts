/**
 * BSI's taxonomy mappings (ADR-0070): reading the file, finding a group's paths, filtering, live file with
 * the bundled copy as fallback. Covers TEST-TAX-01.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetTaxonomyForTests, loadTaxonomy } from '@/data/taxonomyLoader';
import { groupPaths, levelOptions, matchesTaxonomy, parseTaxonomy } from '@/models/taxonomy';
import { getLibraryManifest } from '@/data/libraryManifest';
import { libraryRawUrl } from '@/config';
import { logger } from '@/shared/logger';
import type { Catalog } from '@/models/catalog';
import gsFile from '../../schemas/bsi/taxonomy/ebe77c16-3ddc-42ce-8d53-eff5b6e23334.taxonomy.json';
import kernelFile from '../../schemas/bsi/taxonomy/870cdae4-9c16-4e96-a357-40b02c02b34c.taxonomy.json';

// adr_refs: ["ADR-0070", "ADR-0039"]

const GS = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';
const catalog = (identifier?: string): Catalog => ({
  uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
  metadata: { title: 'c', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z', ...(identifier ? { documentIds: [{ identifier }] } : {}) },
});
const path = (l1: string, l2?: string, l3?: string) => ({ 'Taxonomy-L1': l1, ...(l2 ? { 'Taxonomy-L2': l2 } : {}), ...(l3 ? { 'Taxonomy-L3': l3 } : {}) });
const file = (mappings: unknown[]) => ({ 'schema-version': '2.0', artifact: { type: 'catalog', 'document-ids': [{ identifier: GS }] }, mappings });

describe('parseTaxonomy', () => {
  it('reads both published files', () => {
    for (const [f, groups] of [[gsFile, 20], [kernelFile, 14]] as const) {
      const t = parseTaxonomy(f);
      expect(t.groups).toHaveLength(groups);
      expect(t.catalogPaths.length).toBeGreaterThan(20);
      expect(t.catalogPaths[0]).toEqual(['Detect', 'Monitoring & Observability', 'Telemetry Management']);
    }
  });

  it('ends a path at its first missing level and skips what it cannot read', () => {
    const t = parseTaxonomy(file([
      { type: 'group', id: 'g', paths: [path('A'), path('A', 'B'), { 'Taxonomy-L2': 'x' }, null, path('A', '', 'C'), { 'Taxonomy-L1': 7 }] },
      { type: 'group', paths: [path('A')] },
      { type: 'control', id: 'c', paths: [path('A')] },
      null,
    ]));
    expect(t.groups).toEqual([{ id: 'g', paths: [['A'], ['A', 'B']] }]);
    expect(t.catalogPaths).toEqual([]);
  });

  it.each([[null], [{}], [{ mappings: [] }], [{ ...file([]), 'schema-version': '3.0' }], [file([])]])('refuses %j', (raw) => {
    expect(() => parseTaxonomy(raw)).toThrow();
  });
});

describe('groups and filter', () => {
  const t = parseTaxonomy(file([{ type: 'group', id: '_u1', uuid: 'u1', paths: [path('A', 'B', 'C'), path('D', 'E')] }]));

  it('finds a group by id, else by its alt-identifier; no mapping is undefined', () => {
    expect(groupPaths(t, { id: '_u1', title: 'x' })).toHaveLength(2);
    expect(groupPaths(t, { id: 'ASST', title: 'x', props: [{ name: 'alt-identifier', value: 'U1' }] })).toHaveLength(2);
    expect(groupPaths(t, { id: 'ASST', title: 'x' })).toBeUndefined();
    expect(groupPaths(t, { title: 'x' })).toBeUndefined();
  });

  it('all chosen levels must be on the same path', () => {
    const paths = groupPaths(t, { id: '_u1', title: 'x' });
    expect(matchesTaxonomy(paths, [])).toBe(true);
    expect(matchesTaxonomy(paths, ['A', 'B'])).toBe(true);
    expect(matchesTaxonomy(paths, ['A', 'E'])).toBe(false);
    expect(matchesTaxonomy(undefined, ['A'])).toBe(false);
    expect(matchesTaxonomy(undefined, [])).toBe(true);
  });

  it('offers the next level’s values under the chosen ones', () => {
    const all = t.groups.flatMap((g) => g.paths);
    expect(levelOptions(all, [])).toEqual(['A', 'D']);
    expect(levelOptions(all, ['D'])).toEqual(['E']);
    expect(levelOptions(all, ['D', 'E'])).toEqual([]);
  });
});

describe('loadTaxonomy', () => {
  beforeEach(() => _resetTaxonomyForTests());
  const ok = (doc: unknown) => vi.fn(async () => ({ ok: true, status: 200, json: async () => doc }) as Response) as unknown as typeof fetch;

  it('asks for nothing when BSI maps no such document', async () => {
    const fetch = ok(gsFile);
    expect(await loadTaxonomy(catalog(), { fetch })).toBeUndefined();
    expect(await loadTaxonomy(catalog('1946aa58-409e-4af2-b12d-be237c4090f3'), { fetch })).toBeUndefined();
    expect(await loadTaxonomy(catalog('constructor'), { fetch })).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the live file, once per session', async () => {
    const fetch = ok(gsFile);
    expect((await loadTaxonomy(catalog(GS), { fetch }))?.source).toBe('live');
    await loadTaxonomy(catalog(GS.toUpperCase()), { fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(libraryRawUrl(getLibraryManifest().taxonomies![GS]!), expect.anything());
  });

  it.each([
    ['unreachable', vi.fn(async () => Promise.reject(new Error('down'))) as unknown as typeof fetch],
    ['another format', ok({ hello: 1 })],
    ['another document’s mapping', ok(kernelFile)],
  ])('%s → bundled copy, logged; the next call tries again', async (_n, fetch) => {
    const warn = vi.spyOn(logger, 'warn');
    const r = await loadTaxonomy(catalog(GS), { fetch });
    expect(r).toMatchObject({ source: 'bundled' });
    expect(r!.taxonomy.groups).toHaveLength(20);
    expect(warn).toHaveBeenCalledWith(expect.any(String), expect.arrayContaining(['ADR-0070']), expect.anything());
    expect((await loadTaxonomy(catalog(GS), { fetch: ok(gsFile) }))?.source).toBe('live');
    warn.mockRestore();
  });

  it('every mapping in the library index has a bundled copy', async () => {
    const fetch = vi.fn(async () => Promise.reject(new Error('down'))) as unknown as typeof globalThis.fetch;
    const ids = Object.keys(getLibraryManifest().taxonomies ?? {});
    expect(ids).toHaveLength(2);
    for (const id of ids) expect((await loadTaxonomy(catalog(id), { fetch }))?.source).toBe('bundled');
  });
});
