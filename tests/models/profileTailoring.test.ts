/**
 * Profile tailoring helpers for the profile Groups and Modify tabs (ADR-0047 §6, amends ADR-0032).
 * Pure and immutable: every helper returns a new profile and leaves its input untouched; empty
 * arrays/objects are never written. Decision IDs: ADR-0047, ADR-0032, ADR-0040.
 * Covers TEST-TAILOR-01.
 */
import { applyProfileModify } from '@/models/profileModify';
import { describe, it, expect } from 'vitest';
import {
  getMergeStructure,
  setMergeStructure,
  addGroup,
  newGroupIdentity,
  updateGroup,
  removeGroup,
  getGroupAt,
  setGroupControls,
  getGroupControlIds,
  getSetParameterValues,
  setParameterValues,
  removeSetParameter,
  getAlter,
  addAlterRemove,
  removeAlterRemove,
  addAlterItem,
  describeStructure,
  removeAlterAdd,
  unresolvedTailoring,
} from '@/models/profileTailoring';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import type { Profile } from '@/models/profile';
import type { Control } from '@/models/control';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';
import { getReadableId } from '@/models/readableId';

const resourceUuid = '6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60';

function baseProfile(): Profile {
  return {
    uuid: '0b7f3c1a-2d4e-4f6a-8b9c-0d1e2f3a4b5c',
    metadata: {
      title: 'Tailoring test',
      version: '1.0.0',
      oscalVersion: '1.2.3',
      lastModified: '2026-12-13T09:00:00Z',
    },
    imports: [{ href: `#${resourceUuid}`, includeAll: {} }],
    merge: { asIs: true },
    backMatter: {
      resources: [{ uuid: resourceUuid, title: 'Catalog', rlinks: [{ href: 'catalog.json' }] }],
    },
  };
}

function frozen(p: Profile): Profile {
  return Object.freeze(structuredClone(p)) as Profile;
}

describe('merge structure', () => {
  it('reads as-is by default, flat and custom from the OSCAL choice', () => {
    expect(getMergeStructure({ ...baseProfile(), merge: undefined })).toBe('as-is');
    expect(getMergeStructure(baseProfile())).toBe('as-is');
    expect(getMergeStructure({ ...baseProfile(), merge: { flat: {} } })).toBe('flat');
    expect(getMergeStructure({ ...baseProfile(), merge: { custom: {} } })).toBe('custom');
  });

  it('sets exactly one structure, keeps the combine method, does not mutate the input', () => {
    const p = frozen({ ...baseProfile(), merge: { asIs: true, combine: { method: 'merge' } } });
    const flat = setMergeStructure(p, 'flat');
    expect(flat.merge).toEqual({ combine: { method: 'merge' }, flat: {} });
    const custom = setMergeStructure(flat, 'custom');
    expect(custom.merge).toEqual({ combine: { method: 'merge' }, custom: {} });
    expect(setMergeStructure(custom, 'as-is').merge).toEqual({
      combine: { method: 'merge' },
      asIs: true,
    });
    expect(p.merge).toEqual({ asIs: true, combine: { method: 'merge' } });
  });

  it('keeps existing custom groups when custom is set again', () => {
    const withGroup = addGroup(setMergeStructure(baseProfile(), 'custom'), null, {
      id: 'g1',
      title: 'One',
    });
    expect(setMergeStructure(withGroup, 'custom').merge?.custom?.groups).toHaveLength(1);
  });
});

describe('custom groups', () => {
  const custom = () => setMergeStructure(baseProfile(), 'custom');

  it('adds top-level and nested groups by path, immutably', () => {
    const p0 = frozen(custom());
    const p1 = addGroup(p0, null, { id: 'g1', title: 'First' });
    const p2 = addGroup(p1, [0], { id: 'g1a', title: 'Nested' });
    expect(p0.merge?.custom).toEqual({});
    expect(getGroupAt(p2, [0])?.title).toBe('First');
    expect(getGroupAt(p2, [0, 0])?.id).toBe('g1a');
    expect(getGroupAt(p2, [1])).toBeUndefined();
  });

  it('switches to custom when a group is added to a non-custom profile', () => {
    const p = addGroup(baseProfile(), null, { title: 'Auto' });
    expect(getMergeStructure(p)).toBe('custom');
    expect(p.merge?.asIs).toBeUndefined();
  });

  it('renames a group; its label is one BSI property, removed when blank', () => {
    const p = addGroup(custom(), null, { id: 'g1', title: 'First' });
    const renamed = updateGroup(updateGroup(p, [0], { title: 'Renamed', label: 'G' }), [0], { label: 'G.1' });
    const label = { name: 'label', ns: BSI_PROPERTY_NS, value: 'G.1' };
    expect(getGroupAt(renamed, [0])).toEqual({ id: 'g1', title: 'Renamed', props: [label] });
    expect(getReadableId(getGroupAt(renamed, [0])!)).toBe('G.1');
    expect(getGroupAt(updateGroup(renamed, [0], { label: ' ' }), [0])).toEqual({ id: 'g1', title: 'Renamed' });
  });

  it('a new group gets an id and the matching alt-identifier in BSI’s form (ADR-0062)', () => {
    const { id, props } = newGroupIdentity();
    expect(id).toMatch(/^_[0-9a-f]{8}-[0-9a-f]{4}-4/);
    expect(props).toEqual([{ name: 'alt-identifier', ns: BSI_PROPERTY_NS, value: id!.slice(1) }]);
    const g = addGroup(custom(), null, { title: 'A', id, props });
    expect(getGroupAt(g, [0])).toEqual({ id, title: 'A', props });
  });

  it('removes a group and never leaves an empty groups array', () => {
    const p = addGroup(addGroup(custom(), null, { title: 'A' }), [0], { title: 'A1' });
    const noChild = removeGroup(p, [0, 0]);
    expect(getGroupAt(noChild, [0])).toEqual({ title: 'A' });
    expect(removeGroup(noChild, [0]).merge?.custom).toEqual({});
  });

  it('puts controls into a group as insert-controls/include-controls and clears them', () => {
    const p = setGroupControls(addGroup(custom(), null, { title: 'A' }), [0], ['ac-1', 'ac-2']);
    expect(getGroupAt(p, [0])?.insertControls).toEqual([
      { includeControls: [{ withIds: ['ac-1', 'ac-2'] }] },
    ]);
    expect(getGroupControlIds(getGroupAt(p, [0])!)).toEqual(['ac-1', 'ac-2']);
    const cleared = setGroupControls(p, [0], []);
    expect(getGroupAt(cleared, [0])).toEqual({ title: 'A' });
  });

  it('reads controls of every insert-controls entry (imported data)', () => {
    expect(
      getGroupControlIds({
        title: 'X',
        insertControls: [
          { includeControls: [{ withIds: ['a'] }, { withIds: ['b'] }] },
          { includeControls: [{ withIds: ['a', 'c'] }] },
        ],
      }),
    ).toEqual(['a', 'b', 'c']);
  });
});

describe('set-parameters', () => {
  it('creates, updates and clears a value without dropping other fields', () => {
    const p0 = frozen(baseProfile());
    const p1 = setParameterValues(p0, 'ac-1_prm_1', ['monthly']);
    expect(p1.modify?.setParameters).toEqual([{ paramId: 'ac-1_prm_1', values: ['monthly'] }]);
    expect(getSetParameterValues(p1, 'ac-1_prm_1')).toEqual(['monthly']);
    const withLabel = {
      ...p1,
      modify: { setParameters: [{ paramId: 'ac-1_prm_1', values: ['monthly'], label: 'Freq' }] },
    };
    const p2 = setParameterValues(withLabel, 'ac-1_prm_1', []);
    expect(p2.modify?.setParameters).toEqual([{ paramId: 'ac-1_prm_1', label: 'Freq' }]);
    expect(p0.modify).toBeUndefined();
  });

  it('removes a set-parameter and drops an empty modify', () => {
    const p = removeSetParameter(setParameterValues(baseProfile(), 'x', ['1']), 'x');
    expect(p.modify).toBeUndefined();
  });

  it('keeps alters when the last set-parameter is removed', () => {
    const p = addAlterRemove(setParameterValues(baseProfile(), 'x', ['1']), 'ac-1', {
      byName: 'guidance',
    });
    expect(removeSetParameter(p, 'x').modify).toEqual({
      alters: [{ controlId: 'ac-1', removes: [{ byName: 'guidance' }] }],
    });
  });
});

describe('alters', () => {
  it('adds and removes removes by id, name or class', () => {
    const p0 = frozen(baseProfile());
    const p1 = addAlterRemove(p0, 'ac-1', { byId: 'ac-1_gdn' });
    const p2 = addAlterRemove(p1, 'ac-1', { byClass: 'bsi' });
    expect(getAlter(p2, 'ac-1')?.removes).toEqual([{ byId: 'ac-1_gdn' }, { byClass: 'bsi' }]);
    const p3 = removeAlterRemove(p2, 'ac-1', 0);
    expect(getAlter(p3, 'ac-1')?.removes).toEqual([{ byClass: 'bsi' }]);
    expect(removeAlterRemove(p3, 'ac-1', 0).modify).toBeUndefined();
    expect(p0.modify).toBeUndefined();
  });

  it('ignores a blank remove value', () => {
    expect(addAlterRemove(baseProfile(), 'ac-1', { byName: '  ' }).modify).toBeUndefined();
  });

  it('adds a part at a position', () => {
    const p1 = addAlterItem(baseProfile(), 'ac-1', { kind: 'part', position: 'ending', name: 'guidance', prose: 'Do it.' });
    const p2 = addAlterItem(p1, 'ac-1', { kind: 'part', position: 'after', byId: 'ac-1_smt', name: 'item', title: 'Extra', prose: 'More.' });
    const p3 = addAlterItem(p2, 'ac-1', { kind: 'part', position: 'starting', name: 'x', prose: '' });
    expect(getAlter(p3, 'ac-1')?.adds).toEqual([
      { position: 'ending', parts: [{ name: 'guidance', prose: 'Do it.' }] },
      {
        position: 'after',
        byId: 'ac-1_smt',
        parts: [{ name: 'item', title: 'Extra', prose: 'More.' }],
      },
      { position: 'starting', parts: [{ name: 'x' }] },
    ]);
    expect(getAlter(removeAlterAdd(p3, 'ac-1', 1), 'ac-1')?.adds).toHaveLength(2);
  });

  it('refuses a part without a name', () => {
    expect(
      addAlterItem(baseProfile(), 'ac-1', { kind: 'part', position: 'ending', name: ' ', prose: 'x' })
        .modify,
    ).toBeUndefined();
  });
});

describe('addAlterItem: everything OSCAL can add (ADR-0089)', () => {
  const added = (...inputs: Parameters<typeof addAlterItem>[2][]) =>
    getAlter(inputs.reduce((p, input) => addAlterItem(p, 'ac-1', input), baseProfile()), 'ac-1')?.adds;

  it('a property, a link, a parameter and a title', () => {
    expect(
      added(
        { kind: 'prop', position: 'ending', name: 'tags', value: 'a, b', ns: 'https://example.org/ns' },
        { kind: 'link', position: 'starting', href: '#r1', rel: 'reference', text: 'Source' },
        { kind: 'param', position: 'after', byId: 'ac-1_prm_1', id: 'p2', label: 'a period' },
        { kind: 'title', title: 'New title' },
      ),
    ).toEqual([
      { position: 'ending', props: [{ name: 'tags', value: 'a, b', ns: 'https://example.org/ns' }] },
      { position: 'starting', links: [{ href: '#r1', rel: 'reference', text: 'Source' }] },
      { position: 'after', byId: 'ac-1_prm_1', params: [{ id: 'p2', label: 'a period' }] },
      { title: 'New title' },
    ]);
  });

  it('into a part, at its start or end', () => {
    expect(added({ kind: 'prop', position: 'ending', byId: 'ac-1_smt', name: 'x', value: 'y' }, { kind: 'title', byId: 'ac-1_smt', title: 'T' })).toEqual([
      { position: 'ending', byId: 'ac-1_smt', props: [{ name: 'x', value: 'y' }] },
      { byId: 'ac-1_smt', title: 'T' },
    ]);
  });

  it.each([
    ['a property without a value', { kind: 'prop', position: 'ending', name: 'x', value: ' ' }],
    ['a property whose name is no token', { kind: 'prop', position: 'ending', name: 'two words', value: 'x' }],
    ['a link without a target', { kind: 'link', position: 'ending', href: '' }],
    ['a parameter whose id is no token', { kind: 'param', position: 'ending', id: '1p' }],
    ['a namespace that is no URI', { kind: 'prop', position: 'ending', name: 'x', value: 'y', ns: 'my ns' }],
    ['a place next to nothing', { kind: 'param', position: 'before', id: 'p' }],
    ['a title of blanks', { kind: 'title', title: '  ' }],
  ] as const)('refuses %s', (_n, input) => expect(added(input)).toBeUndefined());

  it('the result applies: the resolved control has it all', () => {
    const control = { id: 'ac-1', title: 'Policy', params: [{ id: 'ac-1_prm_1' }], parts: [{ id: 'ac-1_smt', name: 'statement' }] } as Control;
    let p = addAlterItem(baseProfile(), 'ac-1', { kind: 'param', position: 'before', byId: 'ac-1_prm_1', id: 'p0' });
    p = addAlterItem(p, 'ac-1', { kind: 'title', title: 'New' });
    p = addAlterItem(p, 'ac-1', { kind: 'link', position: 'ending', byId: 'ac-1_smt', href: '#r1' });
    const r = applyProfileModify(new Map([['ac-1', control]]), p.modify).controlsById.get('ac-1')!;
    expect(r).toMatchObject({ title: 'New', params: [{ id: 'p0' }, { id: 'ac-1_prm_1' }], parts: [{ links: [{ href: '#r1' }] }] });
  });
});

describe('describeStructure (ADR-0088)', () => {
  const bsi = (name: string, value: string) => ({ name, value, ns: BSI_PROPERTY_NS });
  const withProps = (props: Profile['metadata']['props']): Profile => {
    const p = baseProfile();
    return { ...p, metadata: { ...p.metadata, props } };
  };
  it('a profile that describes itself with BSI properties says how it is structured', () => {
    const p = setMergeStructure(withProps([bsi('scope_product', 'X')]), 'flat');
    expect(describeStructure(p).metadata.props).toEqual([bsi('scope_product', 'X'), bsi('chapters-structure', 'FLAT')]);
    expect(describeStructure(setMergeStructure(describeStructure(p), 'custom')).metadata.props?.at(-1)).toEqual(bsi('chapters-structure', 'CUSTOM'));
  });
  it('any other profile stays as it is', () => {
    const p = setMergeStructure(withProps([{ name: 'keywords', value: 'x', ns: 'https://osiris-of-iris.github.io/talos/ns' }]), 'flat');
    expect(describeStructure(p)).toBe(p);
    const done = describeStructure(setMergeStructure(withProps([bsi('scope_product', 'X')]), 'as-is'));
    expect(describeStructure(done)).toBe(done);
  });
});

describe('unresolvedTailoring', () => {
  const controls = new Map<string, Control>([
    ['ac-1', { id: 'ac-1', title: 'Policy', params: [{ id: 'ac-1_prm_1' }] }],
    ['_uuid-1', { id: 'ac-1', title: 'Policy', params: [{ id: 'ac-1_prm_1' }] }],
    ['ac-2', { id: 'ac-2', title: 'Accounts' }],
  ]);

  it('lists set-parameters and alters outside the resolved set', () => {
    let p = setParameterValues(baseProfile(), 'ac-1_prm_1', ['a']);
    p = setParameterValues(p, 'zz_prm', ['b']);
    p = addAlterRemove(p, 'ac-2', { byName: 'x' });
    p = addAlterRemove(p, '_uuid-1', { byName: 'y' });
    p = addAlterRemove(p, 'gone-9', { byName: 'z' });
    const r = unresolvedTailoring(p, controls);
    expect(r.setParameterIds).toEqual(['zz_prm']);
    expect(r.alterControlIds).toEqual(['gone-9']);
  });
});

describe('schema validity (ADR-0040)', () => {
  it('a profile built through every helper validates (combine is not set: in 1.2.3 it must be an empty object) against the NIST 1.2.3 profile schema', async () => {
    let p = addGroup(baseProfile(), null, { id: 'g1', title: 'Group one' });
    p = addGroup(p, [0], { title: 'Sub' });
    p = setGroupControls(p, [0, 0], ['ac-1']);
    p = setParameterValues(p, 'ac-1_prm_1', ['monthly']);
    p = addAlterRemove(p, 'ac-1', { byName: 'guidance' });
    p = addAlterItem(p, 'ac-1', { kind: 'part', position: 'after', byId: 'ac-1_smt', name: 'item', prose: 'Extra *text*.' });
    for (const r of [{ byItemName: 'prop', byNs: 'https://example.org/ns' }, { byItemName: 'link' }]) p = addAlterRemove(p, 'ac-1', r);
    p = addAlterItem(p, 'ac-1', { kind: 'prop', position: 'ending', byId: 'ac-1_smt', name: 'x', value: 'y', ns: 'https://example.org/ns' });
    p = addAlterItem(p, 'ac-1', { kind: 'link', position: 'ending', href: 'https://example.org', text: 'See' });
    p = addAlterItem(p, 'ac-1', { kind: 'param', position: 'after', byId: 'ac-1_prm_1', id: 'p2', label: 'a period' });
    p = addAlterItem(p, 'ac-1', { kind: 'title', title: 'New' });
    const report = await checkArtifactCompliance('profile', p);
    expect(report.issues.filter((i) => i.source === 'schema')).toEqual([]);
  });
});
