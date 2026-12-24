/**
 * Prerequisites a selection of controls lacks (BSI's links `rel=required`): chains, circles, what else covers them, what the
 * source does not have. Decision IDs: ADR-0001, ADR-0097. Covers TEST-PREREQ-01.
 */
import { describe, expect, it } from 'vitest';
import { excludedPrerequisites, missingPrerequisites, requiredIds } from '@/data/prerequisites';
import { indexControls } from '@/data/catalogResolution';
import type { Control } from '@/models/control';

// adr_refs: ["ADR-0097"]

const control = (id: string, requires: string[] = [], props: Control['props'] = []): Control => ({
  id,
  title: `Title ${id}`,
  props,
  links: requires.map((r) => ({ href: `#${r}`, rel: 'required' })),
});
const find = (selected: string[], controls: Control[], covered: string[] = []) => {
  const { addable, unavailable } = missingPrerequisites(new Set(selected), indexControls(controls), new Set(covered));
  return {
    addable: addable.map((p) => `${p.control.id}<${p.requiredBy.map((c) => c.id).join('+')}`),
    unavailable: unavailable.map((p) => `${p.id}<${p.requiredBy.map((c) => c.id).join('+')}`),
  };
};

describe('requiredIds', () => {
  it('reads only required controls, not related ones or addresses', () => {
    const links = [{ href: '#A', rel: 'required' }, { href: '#B', rel: 'related' }, { href: 'https://x.org', rel: 'required' }, { href: '#A', rel: 'required' }];
    expect(requiredIds({ id: 'x', title: 'x', links })).toEqual(['A']);
    expect(requiredIds({ id: 'x', title: 'x' })).toEqual([]);
  });
});

describe('missingPrerequisites', () => {
  it('is empty when nothing is missing or nothing selected', () => {
    const controls = [control('A', ['B']), control('B')];
    expect(find(['A', 'B'], controls)).toEqual({ addable: [], unavailable: [] });
    expect(find([], controls)).toEqual({ addable: [], unavailable: [] });
  });

  it('follows chains, so that adding them once is enough, and ends in circles', () => {
    const controls = [control('A', ['B']), control('B', ['C']), control('C', ['A', 'B'])];
    expect(find(['A'], controls).addable).toEqual(['B<A+C', 'C<B']);
    expect(find(['A', 'B', 'C'], controls).addable).toEqual([]);
  });

  it('names every selected control that requires it', () => {
    expect(find(['A', 'D'], [control('A', ['B']), control('D', ['B']), control('B')]).addable).toEqual(['B<A+D']);
  });

  it('finds a control by its alt-identifier, in the selection and in the link', () => {
    const uuid = 'AAAAAAAA-0000-4000-8000-000000000001';
    const controls = [control('A', [`_${uuid}`]), control('B', [], [{ name: 'alt-identifier', value: uuid }])];
    expect(find(['A'], controls).addable).toEqual(['B<A']);
    expect(find(['A', `_${uuid.toLowerCase()}`], controls).addable).toEqual([]);
  });

  it('finds it also in a source that knows its controls by their ids only, as a profile that selects by id does', () => {
    const uuid = 'aaaaaaaa-0000-4000-8000-000000000001';
    const a = control('A', [`_${uuid}`]);
    const b = control('B', [], [{ name: 'alt-identifier', value: uuid }]);
    const both = new Map([['A', a], ['B', b]]);
    expect(missingPrerequisites(new Set(['A']), both).addable.map((p) => p.control.id)).toEqual(['B']);
    const lookUp = (id: string) => indexControls([b]).get(id);
    expect(missingPrerequisites(new Set(['A']), new Map([['A', a]]), new Set(['B']), lookUp).unavailable).toEqual([]);
    expect(missingPrerequisites(new Set(['A']), new Map([['A', a]]), new Set(), lookUp).unavailable).toHaveLength(1);
  });

  it('leaves out what is covered elsewhere and what it requires', () => {
    expect(find(['A'], [control('A', ['B']), control('B', ['C']), control('C')], ['B'])).toEqual({ addable: [], unavailable: [] });
  });

  it('asks for no withdrawn control', () => {
    const gone = control('B', ['C'], [{ name: 'status', value: 'withdrawn' }]);
    expect(find(['A'], [control('A', ['B']), gone, control('C')])).toEqual({ addable: [], unavailable: [] });
  });

  it('says which ones the source does not have', () => {
    expect(find(['A'], [control('A', ['X', 'B']), control('B', ['X'])])).toEqual({ addable: ['B<A'], unavailable: ['X<A+B'] });
    expect(find(['A'], [control('A', ['X'])], ['X']).unavailable).toEqual([]);
  });

  it('ignores selected ids nobody knows', () => {
    expect(find(['?'], [control('A', ['B'])])).toEqual({ addable: [], unavailable: [] });
  });

  it('is fast for 1,000 controls in one chain', () => {
    const controls = Array.from({ length: 1000 }, (_, i) => control(`C${i}`, i < 999 ? [`C${i + 1}`] : []));
    const start = performance.now();
    expect(find(['C0'], controls).addable).toHaveLength(999);
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('excludedPrerequisites', () => {
  const find = (included: string[] | 'all', excluded: string[], controls: Control[], elsewhere: string[] = []) =>
    excludedPrerequisites(included === 'all' ? included : new Set(included), new Set(excluded), indexControls(controls), new Set(elsewhere)).map(
      (p) => `${p.control.id}<${p.requiredBy.map((c) => c.id).join('+')}`,
    );
  const chain = [control('A', ['B']), control('B', ['C']), control('C'), control('D')];

  it('names an excluded control that one that stays requires, along the chain', () => {
    expect(find('all', ['B', 'C'], chain)).toEqual(['B<A', 'C<B']);
    expect(find('all', ['C'], chain)).toEqual(['C<B']);
    expect(find('all', ['D'], chain)).toEqual([]);
  });

  it('says nothing when who requires it is excluded as well, or not included', () => {
    expect(find('all', ['A', 'B', 'C'], chain)).toEqual([]);
    expect(find(['D'], ['C'], chain)).toEqual([]);
    // B is neither included nor excluded: that A lacks it is said at the included controls.
    expect(find(['A'], ['C'], chain)).toEqual([]);
    expect(find(['A', 'B'], ['C'], chain)).toEqual(['C<B']);
  });

  it('says nothing about what another import brings, or what is withdrawn', () => {
    expect(find('all', ['B', 'C'], chain, ['B'])).toEqual([]);
    const withdrawn = [{ name: 'status', value: 'withdrawn' }];
    expect(find('all', ['B'], [control('A', ['B']), control('B', [], withdrawn)])).toEqual([]);
    expect(find('all', ['B'], [control('A', ['B'], withdrawn), control('B')])).toEqual([]);
  });

  it('finds an excluded control by its alt-identifier', () => {
    const uuid = 'AAAAAAAA-0000-4000-8000-000000000001';
    const controls = [control('A', ['B']), control('B', [], [{ name: 'alt-identifier', value: uuid }])];
    expect(find('all', [`_${uuid}`], controls)).toEqual(['B<A']);
  });

  it('is fast for 1,000 controls', () => {
    const many = Array.from({ length: 1000 }, (_, i) => control(`C${i}`, [`C${i + 1}`]));
    const start = performance.now();
    expect(find('all', many.slice(500).map((c) => c.id), many)).toHaveLength(500);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
