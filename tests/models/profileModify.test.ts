/**
 * applyProfileModify (ADR-0050): set-parameters merge into params, alters (removes, adds) tailor the
 * control, unmatched entries become diagnostics, inputs are never mutated, dual keys keep pointing at
 * one tailored object. Decision IDs: ADR-0050, ADR-0021, ADR-0032. Covers TEST-MODIFY-01.
 */
import { describe, it, expect } from 'vitest';
import { applyProfileModify } from '@/models/profileModify';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import type { Control } from '@/models/control';
import type { Modify } from '@/models/profile';
import type { Catalog } from '@/models/catalog';

function ac1(): Control {
  return {
    id: 'ac-1',
    title: 'Policy',
    params: [
      {
        id: 'ac-1_prm_1',
        label: 'Frequency',
        select: { choice: ['monthly', 'yearly'] },
        props: [{ name: 'a', value: '1' }],
      },
      { id: 'ac-1_prm_2', class: 'drop-me' },
    ],
    props: [
      { name: 'alt-identifier', value: '11111111-1111-4111-8111-111111111111' },
      { name: 'sort-id', value: 'ac-01', ns: 'https://example.org/ns' },
    ],
    links: [{ href: '#ref', rel: 'reference' }],
    parts: [
      {
        id: 'ac-1_smt',
        name: 'statement',
        prose: 'Review {{ insert: param, ac-1_prm_1 }}.',
        parts: [{ id: 'ac-1_smt.a', name: 'item', prose: 'First.' }],
      },
      { id: 'ac-1_gdn', name: 'guidance', class: 'bsi', prose: 'Guidance.' },
    ],
  };
}

function index(...controls: Control[]): Map<string, Control> {
  const m = new Map<string, Control>();
  for (const c of controls) {
    m.set(c.id, c);
    const alt = c.props?.find((p) => p.name === 'alt-identifier')?.value;
    if (alt) m.set(`_${alt}`, c);
  }
  return m;
}

const run = (
  modify: Modify | undefined,
  controls = index(ac1(), { id: 'ac-2', title: 'Accounts' }),
) => applyProfileModify(controls, modify);

describe('no modify', () => {
  it('returns the same control objects and no diagnostics', () => {
    const input = index(ac1());
    const r = applyProfileModify(input, undefined);
    expect(r.controlsById.get('ac-1')).toBe(input.get('ac-1'));
    expect(r.diagnostics).toEqual([]);
  });
});

describe('set-parameters', () => {
  it('replaces values/label/usage/class/remarks, drops select for values, appends props/links', () => {
    const r = run({
      setParameters: [
        {
          paramId: 'ac-1_prm_1',
          values: ['monthly'],
          label: 'How often',
          usage: 'Use wisely',
          class: 'tailored',
          remarks: 'note',
          props: [{ name: 'b', value: '2' }],
          links: [{ href: '#x' }],
        },
      ],
    });
    expect(r.controlsById.get('ac-1')!.params![0]).toEqual({
      id: 'ac-1_prm_1',
      label: 'How often',
      usage: 'Use wisely',
      values: ['monthly'],
      class: 'tailored',
      remarks: 'note',
      props: [
        { name: 'a', value: '1' },
        { name: 'b', value: '2' },
      ],
      links: [{ href: '#x' }],
    });
  });

  it('a set-parameter with select replaces the select and drops values', () => {
    const c = ac1();
    c.params![0]!.values = ['yearly'];
    delete c.params![0]!.select;
    const r = applyProfileModify(index(c), {
      setParameters: [{ paramId: 'ac-1_prm_1', select: { howMany: 'one', choice: ['a', 'b'] } }],
    });
    const p = r.controlsById.get('ac-1')!.params![0]!;
    expect(p.select).toEqual({ howMany: 'one', choice: ['a', 'b'] });
    expect(p.values).toBeUndefined();
  });

  it('a set-parameter without values keeps the param values', () => {
    const c = ac1();
    c.params![0]!.values = ['yearly'];
    const r = applyProfileModify(index(c), {
      setParameters: [{ paramId: 'ac-1_prm_1', label: 'X' }],
    });
    expect(r.controlsById.get('ac-1')!.params![0]!.values).toEqual(['yearly']);
  });

  it('reports an unknown param', () => {
    expect(run({ setParameters: [{ paramId: 'nope', values: ['1'] }] }).diagnostics).toEqual([
      { code: 'set-parameter-unmatched', paramId: 'nope' },
    ]);
  });
});

describe('immutability and dual keys', () => {
  it('never mutates the input and maps both keys to one tailored object', () => {
    const input = index(ac1());
    const before = structuredClone(input.get('ac-1'));
    const r = applyProfileModify(input, {
      setParameters: [{ paramId: 'ac-1_prm_1', values: ['monthly'] }],
      alters: [{ controlId: 'ac-1', removes: [{ byName: 'guidance' }] }],
    });
    expect(input.get('ac-1')).toEqual(before);
    const tailored = r.controlsById.get('ac-1');
    expect(tailored).not.toBe(input.get('ac-1'));
    expect(r.controlsById.get('_11111111-1111-4111-8111-111111111111')).toBe(tailored);
  });

  it('finds the control of an alter by its alt-identifier key', () => {
    const r = run({
      alters: [
        { controlId: '_11111111-1111-4111-8111-111111111111', adds: [{ title: 'Renamed' }] },
      ],
    });
    expect(r.controlsById.get('ac-1')!.title).toBe('Renamed');
  });
});

describe('alters: removes', () => {
  const parts = (r: ReturnType<typeof run>) => r.controlsById.get('ac-1')!.parts!.map((p) => p.id);

  it('by-name removes parts and props', () => {
    const r = run({
      alters: [{ controlId: 'ac-1', removes: [{ byName: 'guidance' }, { byName: 'sort-id' }] }],
    });
    expect(parts(r)).toEqual(['ac-1_smt']);
    expect(r.controlsById.get('ac-1')!.props!.map((p) => p.name)).toEqual(['alt-identifier']);
  });

  it('by-id removes nested parts and params', () => {
    const r = run({
      alters: [{ controlId: 'ac-1', removes: [{ byId: 'ac-1_smt.a' }, { byId: 'ac-1_prm_2' }] }],
    });
    expect(r.controlsById.get('ac-1')!.parts![0]!.parts).toBeUndefined();
    expect(r.controlsById.get('ac-1')!.params!.map((p) => p.id)).toEqual(['ac-1_prm_1']);
  });

  it('by-class, by-ns and by-item-name', () => {
    expect(parts(run({ alters: [{ controlId: 'ac-1', removes: [{ byClass: 'bsi' }] }] }))).toEqual([
      'ac-1_smt',
    ]);
    const ns = run({
      alters: [{ controlId: 'ac-1', removes: [{ byNs: 'https://example.org/ns' }] }],
    });
    expect(ns.controlsById.get('ac-1')!.props).toHaveLength(1);
    const links = run({ alters: [{ controlId: 'ac-1', removes: [{ byItemName: 'link' }] }] });
    expect(links.controlsById.get('ac-1')!.links).toBeUndefined();
  });

  it('all criteria of one remove must match', () => {
    const r = run({
      alters: [{ controlId: 'ac-1', removes: [{ byName: 'guidance', byClass: 'other' }] }],
    });
    expect(parts(r)).toEqual(['ac-1_smt', 'ac-1_gdn']);
    expect(r.diagnostics).toEqual([
      {
        code: 'alter-remove-unmatched',
        controlId: 'ac-1',
        remove: { byName: 'guidance', byClass: 'other' },
      },
    ]);
  });

  it('records what was removed for display', () => {
    const r = run({ alters: [{ controlId: 'ac-1', removes: [{ byName: 'guidance' }] }] });
    expect(r.tailoring.get(r.controlsById.get('ac-1')!)!.removed).toEqual([
      { itemName: 'part', label: 'guidance (ac-1_gdn)' },
    ]);
  });
});

describe('alters: adds', () => {
  it('ending/starting without by-id add to the control; title replaces', () => {
    const r = run({
      alters: [
        {
          controlId: 'ac-1',
          adds: [
            {
              position: 'ending',
              parts: [{ name: 'assessment', prose: 'Check.' }],
              props: [{ name: 'p', value: 'v' }],
            },
            {
              position: 'starting',
              parts: [{ name: 'overview', prose: 'Intro.' }],
              title: 'Policy (tailored)',
            },
          ],
        },
      ],
    });
    const c = r.controlsById.get('ac-1')!;
    expect(c.parts!.map((p) => p.name)).toEqual([
      'overview',
      'statement',
      'guidance',
      'assessment',
    ]);
    expect(c.props!.at(-1)).toEqual({ name: 'p', value: 'v' });
    expect(c.title).toBe('Policy (tailored)');
    expect(r.tailoring.get(c)!.addedParts.map((p) => p.name)).toEqual(['assessment', 'overview']);
  });

  it('default position is ending', () => {
    const r = run({ alters: [{ controlId: 'ac-1', adds: [{ parts: [{ name: 'x' }] }] }] });
    expect(r.controlsById.get('ac-1')!.parts!.at(-1)!.name).toBe('x');
  });

  it('before/after by-id insert next to a part, starting/ending by-id inside it', () => {
    const r = run({
      alters: [
        {
          controlId: 'ac-1',
          adds: [
            { position: 'after', byId: 'ac-1_smt', parts: [{ name: 'after-smt' }] },
            { position: 'before', byId: 'ac-1_smt.a', parts: [{ name: 'before-a' }] },
            { position: 'ending', byId: 'ac-1_smt', parts: [{ name: 'inside-end' }] },
          ],
        },
      ],
    });
    const c = r.controlsById.get('ac-1')!;
    expect(c.parts!.map((p) => p.name)).toEqual(['statement', 'after-smt', 'guidance']);
    expect(c.parts![0]!.parts!.map((p) => p.name)).toEqual(['before-a', 'item', 'inside-end']);
  });

  it('before/after by-id a param insert params next to it', () => {
    const r = run({
      alters: [
        {
          controlId: 'ac-1',
          adds: [{ position: 'before', byId: 'ac-1_prm_2', params: [{ id: 'new_prm' }] }],
        },
      ],
    });
    expect(r.controlsById.get('ac-1')!.params!.map((p) => p.id)).toEqual([
      'ac-1_prm_1',
      'new_prm',
      'ac-1_prm_2',
    ]);
  });

  it('reports an add whose by-id is not found and an alter for an unknown control', () => {
    const r = run({
      alters: [
        {
          controlId: 'ac-1',
          adds: [{ position: 'after', byId: 'missing', parts: [{ name: 'x' }] }],
        },
        { controlId: 'zz-9', removes: [{ byName: 'guidance' }] },
      ],
    });
    expect(r.diagnostics).toEqual([
      { code: 'alter-add-target-unmatched', controlId: 'ac-1', byId: 'missing' },
      { code: 'alter-control-unmatched', controlId: 'zz-9' },
    ]);
  });

  it('applies alters before set-parameters, so an added param can be set', () => {
    const r = run({
      setParameters: [{ paramId: 'new_prm', values: ['42'] }],
      alters: [{ controlId: 'ac-2', adds: [{ params: [{ id: 'new_prm' }] }] }],
    });
    expect(r.controlsById.get('ac-2')!.params).toEqual([{ id: 'new_prm', values: ['42'] }]);
    expect(r.diagnostics).toEqual([]);
  });
});

describe('schema validity', () => {
  it('a tailored control is still a valid catalog control (NIST 1.2.3)', async () => {
    const r = run({
      setParameters: [{ paramId: 'ac-1_prm_1', values: ['monthly'] }],
      alters: [
        {
          controlId: 'ac-1',
          removes: [{ byName: 'guidance' }],
          adds: [
            { position: 'after', byId: 'ac-1_smt', parts: [{ name: 'item', prose: 'Added.' }] },
          ],
        },
      ],
    });
    const catalog: Catalog = {
      uuid: '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d',
      metadata: {
        title: 'Tailored',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-13T12:00:00Z',
      },
      controls: [r.controlsById.get('ac-1')!],
    };
    const report = await checkArtifactCompliance('catalog', catalog);
    expect(report.issues.filter((i) => i.source === 'schema')).toEqual([]);
  });
});
