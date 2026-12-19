/**
 * Comparing two versions of a control set (ADR-0055 §1, §2): matched by id only — a label that moved
 * to another control is not a match —, with added, removed, newly withdrawn and changed controls.
 * Covers TEST-UPDATE-01.
 */
import { describe, it, expect } from 'vitest';
import { diffControls, isWithdrawn, mergeRemovedControls } from '@/models/controlDiff';
import { indexCatalogControls } from '@/data/catalogResolution';
import { parseOscalDocument } from '@/models/envelope';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import v1 from '../data/updates/catalog-v1.json';
import v2 from '../data/updates/catalog-v2.json';

const controls = (doc: unknown) => indexCatalogControls(parseOscalDocument<Catalog>(doc).artifact);
const id = (n: number) => `_b200000${n}-0000-4000-8000-00000000000${n}`;

describe('diffControls', () => {
  const diff = diffControls(controls(v1), controls(v2));

  it('lists each control once, by what happened to it', () => {
    expect(diff.added.map((c) => c.id)).toEqual([id(5)]);
    expect(diff.removed.map((c) => c.id)).toEqual([id(2)]);
    expect(diff.withdrawn.map((c) => c.id)).toEqual([id(4)]);
    expect(diff.changed.map((c) => c.control.id)).toEqual([id(3)]);
  });

  it('does not match by label: UPD.2 moved to a new control, the old one is removed', () => {
    expect(diff.removed[0]!.title).toBe('Lock the server room');
    expect(diff.added[0]!.title).toBe('Review suppliers');
  });

  it('names what changed', () => {
    expect(diff.changed[0]!.aspects).toEqual(['title', 'parameters']);
  });

  it('reports a changed statement, but not a renamed part id', () => {
    const base: Control = { id: 'a', title: 'A', parts: [{ id: 'a_stm', name: 'statement', prose: 'x' }] };
    const map = (c: Control) => new Map([[c.id, c]]);
    expect(diffControls(map(base), map({ ...base, parts: [{ id: 'a_smt', name: 'statement', prose: 'x' }] })).changed).toEqual([]);
    expect(
      diffControls(map(base), map({ ...base, parts: [{ id: 'a_stm', name: 'statement', prose: 'y' }] })).changed[0]!.aspects,
    ).toEqual(['text']);
  });

  it('never matches an old readable id to its `_{uuid}` successor (no migration)', () => {
    const alt = [{ name: 'alt-identifier', value: 'b2000001-0000-4000-8000-000000000001' }];
    const old = indexCatalogControls({ controls: [{ id: 'ASST.1.1', title: 'A', props: alt }] } as unknown as Catalog);
    const d = diffControls(old, controls(v1));
    expect(d.removed.map((c) => c.id)).toEqual(['ASST.1.1']);
    expect(d.added.map((c) => c.id)).toContain(id(1));
  });

  it('a control that was already withdrawn is not reported again', () => {
    expect(diffControls(controls(v2), controls(v2)).withdrawn).toEqual([]);
  });
});

describe('isWithdrawn', () => {
  it('reads the OSCAL status prop only', () => {
    const c = (ns?: string): Control => ({ id: 'a', title: 'A', props: [{ name: 'status', value: 'withdrawn', ...(ns ? { ns } : {}) }] });
    expect(isWithdrawn(c())).toBe(true);
    expect(isWithdrawn(c('http://csrc.nist.gov/ns/oscal'))).toBe(true);
    expect(isWithdrawn(c('https://example.org/ns'))).toBe(false);
    expect(isWithdrawn({ id: 'a', title: 'A' })).toBe(false);
  });
});

describe('mergeRemovedControls', () => {
  const a: Control = { id: 'a', title: 'A', controls: [{ id: 'a.1', title: 'A1' }] };
  const b: Control = { id: 'b', title: 'B' };
  it('accumulates over updates, without nested controls, and forgets a control that returned', () => {
    expect(mergeRemovedControls([b], [a], new Map())).toEqual([b, { id: 'a', title: 'A' }]);
    expect(mergeRemovedControls([b], [a], new Map([['b', b]]))).toEqual([{ id: 'a', title: 'A' }]);
  });
});
