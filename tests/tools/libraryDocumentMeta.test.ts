/**
 * The library index records each document's language and keywords (PO 2026-12-12), read with the
 * same rule as the app (`src/models/documentProps.ts`) — the generator is plain Node and keeps its
 * own copy of the rule, so this test pins the two together. Since ADR-0046 it also records each
 * document's document-id identifiers, version and last-modified, for the "newer version published"
 * check. Decision IDs: ADR-0001, ADR-0039, ADR-0045, ADR-0046. Covers TEST-LIB-08.
 */
import { describe, it, expect } from 'vitest';
import { buildLibraryIndex, documentMetaFromOscal } from '../../tools/libraryLayout.mjs';
import { getDocumentKeywords, getDocumentLanguage } from '@/models/documentProps';
import manifest from '@/data/library-index.json';
import kernelJson from '../data/bsi/kernel-labelled-excerpt.json';

const BSI_NS = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces';

function wrap(props: { name: string; value: string; ns?: string }[]) {
  return { catalog: { uuid: 'u', metadata: { title: 't', props } } };
}

const CASES = [
  [],
  [{ name: 'language', value: 'de', ns: BSI_NS }],
  [
    { name: 'language', value: ' ', ns: BSI_NS },
    { name: 'language', value: 'en-GB' },
    { name: 'language', value: 'fr', ns: 'https://osiris-of-iris.github.io/talos/ns' },
  ],
  [
    { name: 'keywords', value: 'ISMS, Cloud,, cloud', ns: 'https://bsi.bund.de/ns/sdt' },
    { name: 'keywords', value: 'Netze' },
  ],
];

describe('documentMetaFromOscal', () => {
  it('reads the BSI sample: language de, no keywords, its version and last-modified', () => {
    expect(documentMetaFromOscal(kernelJson)).toEqual({
      language: 'de',
      version: kernelJson.catalog.metadata.version,
      lastModified: kernelJson.catalog.metadata['last-modified'],
    });
  });

  it('records document-id identifiers (trimmed, de-duplicated, scheme dropped), version and last-modified', () => {
    const doc = {
      profile: {
        uuid: 'u',
        metadata: {
          title: 't',
          version: ' 2026-12-04T02:58:12.236022+00:00 ',
          'last-modified': '2026-12-04T02:58:12.236012+00:00',
          'document-ids': [
            { scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: ' ebe77c16-3ddc-42ce-8d53-eff5b6e23334 ' },
            { identifier: 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334' },
            { scheme: 'https://x', identifier: 'other' },
          ],
        },
      },
    };
    expect(documentMetaFromOscal(doc)).toEqual({
      documentIds: ['ebe77c16-3ddc-42ce-8d53-eff5b6e23334', 'other'],
      version: '2026-12-04T02:58:12.236022+00:00',
      lastModified: '2026-12-04T02:58:12.236012+00:00',
    });
  });

  it.each(CASES.map((c, i) => [i, c] as const))('agrees with the app rule (case %i)', (_i, props) => {
    const meta = documentMetaFromOscal(wrap(props));
    expect(meta.language).toBe(getDocumentLanguage(props));
    expect(meta.keywords ?? []).toEqual(getDocumentKeywords(props));
    expect(meta).not.toHaveProperty('documentIds');
  });

  it('tolerates documents without metadata', () => {
    expect(documentMetaFromOscal({})).toEqual({});
    expect(documentMetaFromOscal(null)).toEqual({});
  });
});

describe('buildLibraryIndex with document metadata', () => {
  const files = [
    { path: 'control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json', sha: 'a', size: 1 },
    { path: 'control_layer/X/X-resolved_catalog.json', sha: 'b', size: 1 },
    { path: 'documentation/namespaces/target_object_categories.csv', sha: 'c', size: 1 },
    { path: 'documentation/namespaces/basethreats.csv', sha: 'd', size: 1 },
    { path: 'documentation/namespaces/practices.csv', sha: 'f', size: 1 },
    { path: 'documentation/schemas/bsi_oscal_overlay_schema.json', sha: 'e', size: 1 },
  ];
  const index = buildLibraryIndex({
    files,
    profiles: new Map(),
    documentMeta: new Map([[files[0]!.path, { language: 'de', keywords: ['ISMS'] }]]),
    source: 's',
    ref: 'main',
    commit: 'c',
    generatedAt: '2026-12-12T00:00:00Z',
  });

  it('adds language/keywords only to entries that have them', () => {
    const [kernel, other] = [...index.entries].sort((a: { path: string }, b: { path: string }) =>
      a.path.localeCompare(b.path),
    );
    expect(kernel).toMatchObject({ language: 'de', keywords: ['ISMS'] });
    expect(other).not.toHaveProperty('language');
    expect(other).not.toHaveProperty('keywords');
  });
});

describe('bundled index', () => {
  it('records document-ids, version and last-modified for every adoptable BSI file that has them (ADR-0046)', () => {
    const gs = (manifest.entries as { path: string; documentIds?: string[]; version?: string; lastModified?: string }[]).find((e) =>
      e.path.endsWith('Grundschutz++-resolved_catalog.json'),
    );
    expect(gs?.documentIds).toEqual(['ebe77c16-3ddc-42ce-8d53-eff5b6e23334']);
    expect(gs?.version).toBeTruthy();
    expect(gs?.lastModified).toBeTruthy();
  });

  it('was generated with document metadata (at least one entry has a language or keywords)', () => {
    const withMeta = (manifest.entries as { language?: string; keywords?: string[] }[]).filter(
      (e) => e.language || (e.keywords && e.keywords.length > 0),
    );
    expect(withMeta.length).toBeGreaterThan(0);
  });
});
