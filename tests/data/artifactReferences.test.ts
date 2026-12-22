/**
 * Every reference a document makes, in one list per type, and which of them are open (ADR-0064 §2);
 * the documents the picker offers and what its search field finds (§3).
 * Covers TEST-REF-09.
 */
import { describe, it, expect } from 'vitest';
import { openReferencesOf, referencesOf } from '@/data/artifactReferences';
import { matchesPickerQuery, pickerItems } from '@/data/referencePicker';
import type { StoredArtifact } from '@/data/db';
import type { LibraryManifestEntry } from '@/data/libraryManifest';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';

// adr_refs: ["ADR-0064", "ADR-0054"]

function rec(type: OscalArtifactType, uuid: string, body: object = {}, md: object = {}): StoredArtifact<OscalArtifact> {
  return {
    uuid,
    type,
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: { uuid, metadata: { title: uuid, version: '1', oscalVersion: '1.2.3', ...md }, ...body } as OscalArtifact,
  };
}
const entry = (o: Partial<LibraryManifestEntry>): LibraryManifestEntry => ({ path: 'p/A-catalog.json', artifactType: 'catalog', title: 'A', category: 'Anwenderkatalog', sha: '', size: 1, ...o });

describe('referencesOf', () => {
  it.each([
    ['profile', { imports: [{ href: '#a' }] }, [['profile-import', '#a']]],
    ['systemSecurityPlan', { importProfile: { href: '#p' } }, [['ssp-baseline', '#p']]],
    ['assessmentPlan', { importSsp: { href: '#s' } }, [['plan-ssp', '#s']]],
    ['assessmentResults', { importAp: { href: '#ap' } }, [['results-plan', '#ap']]],
    ['catalog', {}, []],
  ] as const)('%s', (type, body, expected) => {
    expect(referencesOf(type, rec(type, 'x', body).artifact).map((r) => [r.kind, r.href])).toEqual(expected);
  });

  it('POA&M: its SSP and the results it was made from', () => {
    const p = rec('planOfActionAndMilestones', 'x', { importSsp: { href: '#s' } }, { links: [{ rel: 'source', href: '#r' }, { rel: 'other', href: '#o' }] });
    expect(referencesOf(p.type, p.artifact).map((r) => [r.kind, r.href])).toEqual([['poam-ssp', '#s'], ['poam-results', '#r']]);
  });

  it('component-definition: imports, and each control source once; setting it changes every use', () => {
    const cd = rec('componentDefinition', 'x', {
      importComponentDefinitions: [{ href: '#i' }],
      components: [{ controlImplementations: [{ source: '#c' }, { source: '#d' }] }],
      capabilities: [{ controlImplementations: [{ source: '#c' }] }],
    });
    const refs = referencesOf(cd.type, cd.artifact);
    expect(refs.map((r) => [r.kind, r.href])).toEqual([['component-import', '#i'], ['control-source', '#c'], ['control-source', '#d']]);
    refs[1]!.set(cd.artifact, '#new');
    expect(JSON.stringify(cd.artifact).match(/#new/g)).toHaveLength(2);
    expect(JSON.stringify(cd.artifact)).toContain('#d');
  });
});

describe('openReferencesOf', () => {
  const cd = rec('componentDefinition', 'x', {
    components: [{ controlImplementations: [{ source: '#here' }, { source: '#lib' }, { source: '#gone' }, { source: '#twice' }, { source: '#url' }] }],
    backMatter: {
      resources: [
        { uuid: 'here', documentIds: [{ identifier: 'doc-here' }] },
        { uuid: 'lib', title: 'Official A' },
        { uuid: 'twice', title: 'Same' },
        { uuid: 'url', rlinks: [{ href: 'https://example.org/x' }] },
      ],
    },
  });
  it('lists library-only, unresolved and ambiguous references; resolved and external ones are not open', () => {
    const pool = [rec('catalog', 'c1', {}, { documentIds: [{ identifier: 'doc-here' }] }), rec('catalog', 'c2', {}, { title: 'Same' }), rec('profile', 'p1', {}, { title: 'Same' })];
    const open = openReferencesOf(cd, pool, [entry({ documentTitle: 'Official A' })]);
    expect(open.map((o) => [o.reference.href, o.status])).toEqual([['#lib', 'library'], ['#gone', 'unresolved'], ['#twice', 'ambiguous']]);
  });

  it('results → plan: a title match stays open (§5)', () => {
    const ar = rec('assessmentResults', 'x', { importAp: { href: '#r' }, backMatter: { resources: [{ uuid: 'r', title: 'Audit' }] } });
    expect(openReferencesOf(ar, [rec('assessmentPlan', 'ap', {}, { title: 'Audit' })], []).map((o) => o.status)).toEqual(['unresolved']);
  });
});

describe('picker', () => {
  const mine = rec('catalog', 'root-uuid-1', {}, { title: 'Mein Katalog', documentIds: [{ identifier: 'doc-mine' }], props: [{ name: 'keywords', value: 'Cloud, VPN' }] });
  const library = [
    entry({ documentTitle: 'Offiziell', documentIds: ['doc-a'], uuid: 'uuid-a', keywords: ['ISMS'] }),
    entry({ path: 'p/Mine-catalog.json', title: 'Mine', documentIds: ['doc-mine'] }), // already in the workspace
    entry({ path: 'p/P-profile.json', artifactType: 'profile', title: 'P' }),
  ];

  it('lists fitting documents, workspace first, library ones only when not loaded yet', () => {
    expect(pickerItems([mine, rec('profile', 'p')], library, ['catalog']).map((i) => [i.origin, i.title])).toEqual([['workspace', 'Mein Katalog'], ['library', 'A']]);
  });

  it.each([
    ['katalog', 'Mein Katalog'],
    ['ROOT-uuid-1', 'Mein Katalog'],
    ['doc-mine', 'Mein Katalog'],
    ['vpn', 'Mein Katalog'],
    ['mein cloud', 'Mein Katalog'],
    ['offiziell', 'A'],
    ['uuid-a', 'A'],
    ['doc-a', 'A'],
    ['isms', 'A'],
  ])('finds %s', (query, title) => {
    expect(pickerItems([mine], library, ['catalog']).filter((i) => matchesPickerQuery(i, query)).map((i) => i.title)).toEqual([title]);
  });

  it('needs every word; a blank query matches everything', () => {
    const items = pickerItems([mine], library, ['catalog']);
    expect(items.filter((i) => matchesPickerQuery(i, 'mein isms'))).toHaveLength(0);
    expect(items.filter((i) => matchesPickerQuery(i, '  '))).toHaveLength(2);
  });
});
