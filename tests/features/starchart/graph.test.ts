/**
 * Starchart data (ADR-0075 §2): galaxies, clusters, stars and relationships from the workspace; which
 * documents are shown at first; where a mapping's line ends; documents nobody has.
 * Decision IDs: ADR-0001, ADR-0075, ADR-0073, ADR-0071. Covers TEST-STAR-01.
 */
import { describe, expect, it } from 'vitest';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import type { StoredArtifact } from '@/data/db';
import { buildStarGraph, defaultDocuments, relationsOf, type StarGraph } from '@/features/starchart/graph';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { MappingCollection } from '@/models/mappingCollection';
import type { Profile } from '@/models/profile';
import { control, item, uuidOf } from '../../data/mappingFixtures';

const record = <T extends { uuid: string }>(type: StoredArtifact['type'], artifact: T) =>
  ({ uuid: artifact.uuid, type, origin: 'user', artifact }) as unknown as StoredArtifact<T>;
const meta = (title: string) => ({ title, version: '1', oscalVersion: '1.2.3' });
const linked = (c: Control, ...links: [string, number][]): Control => ({
  ...c,
  links: links.map(([rel, n]) => ({ rel, href: `#_${uuidOf(n).toUpperCase()}` })),
});

const KERNEL = 'aaaaaaaa-0000-4000-8000-000000000001';
const GPP = 'aaaaaaaa-0000-4000-8000-000000000002';
const PROFILE = 'aaaaaaaa-0000-4000-8000-000000000003';
const controls = () => [linked(control('A.1', 1), ['related', 2], ['required', 3], ['reference', 3]), linked(control('A.2', 2), ['related', 1]), control('B.1', 3)];
const catalog = (uuid: string, title: string): Catalog => {
  const [a1, a2, b1] = controls();
  return {
    uuid,
    metadata: meta(title),
    groups: [
      { id: 'a', title: 'Alpha', props: [{ name: 'label', value: 'A' }], controls: [a1!], groups: [{ id: 'a2', title: 'Nested', controls: [a2!] }] },
      { id: 'b', title: 'Beta', controls: [b1!] },
    ],
    controls: [control('0', 9)],
  };
};
const mapping = (maps: [string, ReturnType<typeof item>[], ReturnType<typeof item>[]][], target = `#${KERNEL}`): MappingCollection => ({
  uuid: 'aaaaaaaa-0000-4000-8000-00000000000f',
  metadata: meta('ISO to Kernel'),
  provenance: {},
  mappings: [
    {
      uuid: 'm',
      sourceResource: { type: 'catalog', href: 'ISO.json' },
      targetResource: { type: 'catalog', href: target },
      maps: maps.map(([relationship, sources, targets], i) => ({ uuid: `e${i}`, relationship, sources, targets })),
      sourceGapSummary: { uuid: 'g', unmappedControls: [{ withIds: ['7.9'] }] },
    },
  ],
});
const profile: Profile = { uuid: PROFILE, metadata: meta('My profile'), imports: [{ href: `#${KERNEL}`, includeControls: [{ withIds: [`_${uuidOf(3)}`] }] }] };

function build(catalogs: Catalog[], collections: MappingCollection[], docs?: string[], profiles: Profile[] = [], unrelated = true) {
  const stored = catalogs.map((c) => record('catalog', c));
  const index = buildWorkspaceIndex(stored, profiles.map((p) => record('profile', p)));
  const mappings = collections.map((c) => record('mappingCollection', c));
  return buildStarGraph({ index, catalogs: stored, mappings, documents: new Set(docs ?? defaultDocuments(index, mappings)), unrelated });
}
const names = (g: StarGraph, stars: readonly number[]) => stars.map((s) => g.stars[s]!.name);
const lines = (g: StarGraph) => g.edges.map((e) => `${g.stars[e.a]!.name} ${e.kind} ${g.stars[e.b]!.name}`);

describe('one catalog', () => {
  const g = build([catalog(KERNEL, 'Kernel')], [], [KERNEL]);

  it('is a galaxy; each control one star, also with an alternative id', () => {
    expect(g.galaxies).toMatchObject([{ id: KERNEL, title: 'Kernel', kind: 'catalog' }]);
    expect(names(g, g.galaxies[0]!.stars).sort()).toEqual(['0', 'A.1', 'A.2', 'B.1']);
  });

  it('clusters are the top-level groups, with the controls of their sub-groups', () => {
    expect(g.clusters.map((c) => [c.name, c.title, names(g, c.stars)])).toEqual([['A', 'Alpha', ['A.1', 'A.2']], ['b', 'Beta', ['B.1']]]);
    expect(g.stars.find((s) => s.name === '0')!.cluster).toBe(-1);
  });

  it('related counts once for both directions; other links are no relationship', () => {
    expect(lines(g)).toEqual(['A.1 related A.2', 'A.1 required B.1']);
  });

  it('a single group around everything is no cluster: its sub-groups are', () => {
    const c = catalog(KERNEL, 'Kernel');
    const wrapped = build([{ ...c, controls: undefined, groups: [{ title: 'All', groups: c.groups }] }], [], [KERNEL]);
    expect(wrapped.clusters.map((x) => x.name)).toEqual(['A', 'b']);
  });
});

it('a profile has its own controls, in the groups of their catalog', () => {
  const g = build([catalog(KERNEL, 'Kernel')], [], [PROFILE], [profile]);
  expect(g.galaxies).toMatchObject([{ kind: 'profile', title: 'My profile' }]);
  expect(g.clusters.map((c) => [c.title, names(g, c.stars)])).toEqual([['Beta', ['B.1']]]);
});

describe('mappings', () => {
  const maps = mapping([
    ['subset-of', [item('5.1')], [item('A.1', 1), item('A.2', 2)]],
    ['equivalent-to', [item('5.2')], [item('A.1', 1)]],
    ['equal-to', [item('5.2')], [item('B.1', 3)]],
    ['no-relationship', [item('5.3')], [item('B.1', 3)]],
    ['somehow-like', [item('5.3')], [item('B.1', 3)]],
  ]);

  it('a source nobody has becomes a galaxy of the controls the mapping names, also those without counterpart', () => {
    const g = build([catalog(KERNEL, 'Kernel')], [maps]);
    expect(g.galaxies.map((x) => [x.title, x.kind])).toEqual([['Kernel', 'catalog'], ['ISO', 'unknown']]);
    expect(names(g, g.galaxies[1]!.stars)).toEqual(['5.1', '5.2', '5.3', '7.9']);
    expect(lines(g).filter((l) => /^\d/.test(l))).toEqual([
      '5.1 subset A.1', '5.1 subset A.2', '5.2 equal A.1', '5.2 equal B.1', '5.3 other B.1',
    ]);
    expect(g.notShown).toBe(0);
  });

  it('a line ends in the document the mapping names, even if another shown one has the control too', () => {
    const g = build([catalog(GPP, 'Grundschutz++'), catalog(KERNEL, 'Kernel')], [maps], [GPP, KERNEL]);
    const ends = new Set(g.edges.filter((e) => e.kind === 'subset').map((e) => g.galaxies[g.stars[e.b]!.galaxy]!.title));
    expect([...ends]).toEqual(['Kernel']);
  });

  it('if the named document is missing, the catalog that has the controls is shown and used', () => {
    const elsewhere = mapping([['subset-of', [item('5.1')], [item('SENS.1', 1), item('GONE.1', 77)]]], 'Kernel.json');
    const g = build([catalog(GPP, 'Grundschutz++')], [elsewhere]);
    expect(g.galaxies.map((x) => x.title)).toEqual(['Grundschutz++', 'ISO', 'Kernel']);
    expect(lines(g)).toContain('5.1 subset A.1');
    expect(lines(g)).toContain('5.1 subset GONE.1'); // nobody has it: a star of the missing document
  });

  it('a missing document has the name the BSI library gives it, and is one galaxy however mappings name it', () => {
    const file = mapping([['subset-of', [item('5.1')], [item('X.1', 77)]]], '../../Kernel/BSI-Stand-der-Technik-Kernel-catalog.json');
    const again: MappingCollection = { ...file, uuid: 'again', backMatter: { resources: [{ uuid: 'r', title: 'Kernel', rlinks: [{ href: 'BSI-Stand-der-Technik-Kernel-catalog.json' }] }] } };
    again.mappings = [{ ...file.mappings[0]!, targetResource: { type: 'catalog', href: '#r' } }];
    const g = build([], [file, again]);
    expect(g.galaxies.map((x) => x.title)).toEqual(['ISO', expect.stringMatching(/Kernel$/)]);
    expect(g.galaxies[1]!.title).not.toContain('json');
  });

  it('a document the user took away takes its lines along; a control that is gone from it is counted', () => {
    expect(lines(build([catalog(KERNEL, 'Kernel')], [maps], [])).length).toBe(0);
    const gone = build([catalog(KERNEL, 'Kernel')], [mapping([['subset-of', [item('5.1')], [item('GONE.1', 77)]]])]);
    expect(gone.notShown).toBe(1);
  });

  it('without unrelated controls: only those with a relationship, with their number of all', () => {
    const g = build([catalog(KERNEL, 'Kernel')], [maps], undefined, [], false);
    expect(g.galaxies.map((x) => [names(g, x.stars), x.total])).toEqual([[['A.1', 'A.2', 'B.1'], 4], [['5.1', '5.2', '5.3'], 4]]);
    expect(g.clusters.map((c) => names(g, c.stars))).toEqual([['A.1', 'A.2'], ['B.1']]);
    const all = build([catalog(KERNEL, 'Kernel')], [maps]);
    expect(lines(g)).toEqual(lines(all));
    const related = (x: StarGraph) => relationsOf(x, x.stars.findIndex((s) => s.name === 'A.1')).map((r) => x.stars[r.star]!.name);
    expect(related(g)).toEqual(related(all));
  });

  it('a missing document another one stands in for does not appear again with its controls without counterpart', () => {
    const elsewhere = mapping([['subset-of', [item('5.1')], [item('SENS.1', 1)]]], 'Kernel.json');
    elsewhere.mappings[0]!.targetGapSummary = { uuid: 't', unmappedControls: [{ withIds: ['SENS.2', 'SENS.3'] }] };
    expect(build([catalog(GPP, 'Grundschutz++')], [elsewhere]).galaxies.map((x) => x.title)).toEqual(['Grundschutz++', 'ISO']);
  });

  it('a missing document without any relationship appears only with all controls', () => {
    const gapsOnly = mapping([]);
    expect(build([catalog(KERNEL, 'Kernel')], [gapsOnly], [KERNEL]).galaxies.map((x) => x.title)).toEqual(['Kernel', 'ISO']);
    expect(build([catalog(KERNEL, 'Kernel')], [gapsOnly], [KERNEL], [], false).galaxies.map((x) => x.title)).toEqual(['Kernel']);
  });

  it('a document without any relationship keeps its controls: it would vanish', () => {
    const lonely: Catalog = { uuid: GPP, metadata: meta('Lonely'), controls: [control('X', 50)] };
    const g = build([catalog(KERNEL, 'Kernel'), lonely], [], [KERNEL, GPP], [], false);
    expect(g.galaxies.map((x) => names(g, x.stars))).toEqual([['A.1', 'A.2', 'B.1'], ['X']]);
  });

  it('a control found by its label only is not drawn: the label may belong to another control today', () => {
    const byLabel = build([catalog(KERNEL, 'Kernel')], [mapping([['equal-to', [item('5.1')], [item('A.1')]]])]);
    expect(byLabel.edges.filter((e) => e.mapping)).toEqual([]);
    expect(byLabel.notShown).toBe(1);
  });

  it('a mapped statement is counted, not drawn', () => {
    const statement = mapping([['subset-of', [{ type: 'statement', idRef: '5.1_smt' }], [item('A.1', 1)]]]);
    expect(build([catalog(KERNEL, 'Kernel')], [statement]).notShown).toBe(1);
  });

  it('relationships of a star: from both sides, with the mapping', () => {
    const g = build([catalog(KERNEL, 'Kernel')], [maps]);
    const a1 = g.stars.findIndex((s) => s.name === 'A.1');
    expect(relationsOf(g, a1).map((r) => [g.stars[r.star]!.name, r.edge.kind, r.outgoing, r.edge.mapping])).toEqual([
      ['A.2', 'related', true, undefined],
      ['B.1', 'required', true, undefined],
      ['5.1', 'subset', false, maps.uuid],
      ['5.2', 'equal', false, maps.uuid],
    ]);
  });
});
