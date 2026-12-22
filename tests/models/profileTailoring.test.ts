/**
 * Profile tailoring helpers for the profile Groups and Modify tabs (ADR-0047 §6, amends ADR-0032).
 * Pure and immutable: every helper returns a new profile and leaves its input untouched; empty
 * arrays/objects are never written. Decision IDs: ADR-0047, ADR-0032, ADR-0040.
 * Covers TEST-TAILOR-01.
 */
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
  addAlterPart,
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

  it('adds a part at a position, by-id only for before/after', () => {
    const p1 = addAlterPart(baseProfile(), 'ac-1', {
      position: 'ending',
      part: { name: 'guidance', prose: 'Do it.' },
    });
    const p2 = addAlterPart(p1, 'ac-1', {
      position: 'after',
      byId: 'ac-1_smt',
      part: { name: 'item', title: 'Extra', prose: 'More.' },
    });
    const p3 = addAlterPart(p2, 'ac-1', {
      position: 'starting',
      byId: 'ignored',
      part: { name: 'x', prose: '' },
    });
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
      addAlterPart(baseProfile(), 'ac-1', { position: 'ending', part: { name: ' ', prose: 'x' } })
        .modify,
    ).toBeUndefined();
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
    p = addAlterPart(p, 'ac-1', {
      position: 'after',
      byId: 'ac-1_smt',
      part: { name: 'item', prose: 'Extra *text*.' },
    });
    const report = await checkArtifactCompliance('profile', p);
    expect(report.issues.filter((i) => i.source === 'schema')).toEqual([]);
  });
});
