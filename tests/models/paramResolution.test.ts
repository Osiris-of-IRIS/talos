/**
 * Parameter resolution and statement HTML (ADR-0051): value precedence (by-component → requirement
 * → param values → choices → label → id), choices one / one-or-more, nested params in choices with
 * cycle and depth guard, constraints/guidelines (and their merge from a profile, ADR-0050 §2),
 * markup preserved around inserts, values escaped, statement item tree.
 * Decision IDs: ADR-0051, ADR-0050, ADR-0009, ADR-0016. Covers TEST-PARAM-01.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveParam,
  paramPlainText,
  renderProseHtml,
  buildStatementTree,
  paramTooltipText,
  type ParamContext,
} from '@/models/paramResolution';
import { applyProfileModify } from '@/models/profileModify';
import type { Control, Parameter } from '@/models/control';

const LABELS = {
  oneOf: 'one of',
  oneOrMoreOf: 'one or more of',
  constraints: 'Constraints',
  guidelines: 'Guidelines',
  usage: 'Usage',
};

function ctx(params: Parameter[], layers: ParamContext['layers'] = []): ParamContext {
  return { params: new Map(params.map((p) => [p.id, p])), layers };
}

const freq: Parameter = {
  id: 'freq',
  label: 'frequency',
  select: { howMany: 'one', choice: ['monthly', 'yearly'] },
};
const who: Parameter = { id: 'who', label: 'responsible *role*' };
const fixed: Parameter = { id: 'fixed', values: ['BSI Grundschutz++'] };

describe('resolveParam precedence', () => {
  const layers: ParamContext['layers'] = [
    { source: 'by-component', setParameters: [{ paramId: 'who', values: ['ISB'] }] },
    {
      source: 'requirement',
      setParameters: [
        { paramId: 'who', values: ['CISO'] },
        { paramId: 'freq', values: ['yearly'] },
      ],
    },
  ];

  it('by-component beats requirement beats the param values', () => {
    expect(resolveParam('who', ctx([who, freq], layers))).toEqual({
      kind: 'value',
      paramId: 'who',
      values: ['ISB'],
      source: 'by-component',
    });
    expect(resolveParam('freq', ctx([who, freq], layers))).toEqual({
      kind: 'value',
      paramId: 'freq',
      values: ['yearly'],
      source: 'requirement',
    });
    expect(resolveParam('fixed', ctx([fixed], layers))).toEqual({
      kind: 'value',
      paramId: 'fixed',
      values: ['BSI Grundschutz++'],
      source: 'control',
    });
  });

  it('an empty layer value does not hide a lower layer', () => {
    const r = resolveParam(
      'fixed',
      ctx([fixed], [{ source: 'by-component', setParameters: [{ paramId: 'fixed', values: [] }] }]),
    );
    expect(r).toMatchObject({ kind: 'value', source: 'control' });
  });

  it('falls back to choices, then label, then id', () => {
    expect(resolveParam('freq', ctx([freq]))).toMatchObject({ kind: 'choice', howMany: 'one' });
    expect(resolveParam('who', ctx([who]))).toEqual({
      kind: 'placeholder',
      paramId: 'who',
      label: 'responsible *role*',
      known: true,
    });
    expect(resolveParam('nope', ctx([]))).toEqual({
      kind: 'placeholder',
      paramId: 'nope',
      label: 'nope',
      known: false,
    });
  });

  it('howMany defaults to one', () => {
    expect(resolveParam('c', ctx([{ id: 'c', select: { choice: ['a'] } }]))).toMatchObject({
      howMany: 'one',
    });
    expect(
      resolveParam('c', ctx([{ id: 'c', select: { howMany: 'one-or-more', choice: ['a'] } }])),
    ).toMatchObject({ howMany: 'one-or-more' });
  });
});

describe('nested params in choices', () => {
  const outer: Parameter = {
    id: 'outer',
    select: { choice: ['every {{ insert: param, period }}', 'never'] },
  };
  const period: Parameter = { id: 'period', label: 'period', values: ['30 days'] };

  it('resolves a choice that inserts another param', () => {
    expect(paramPlainText(resolveParam('outer', ctx([outer, period])), LABELS)).toBe(
      'one of: every 30 days | never',
    );
  });

  it('stops at a cycle and at depth 5 with the param id', () => {
    const a: Parameter = { id: 'a', select: { choice: ['x {{ insert: param, b }}'] } };
    const b: Parameter = { id: 'b', select: { choice: ['y {{ insert: param, a }}'] } };
    expect(paramPlainText(resolveParam('a', ctx([a, b])), LABELS)).toBe('one of: x one of: y a');
    const chain = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      select: { choice: [`{{ insert: param, p${i + 1} }}`] },
    }));
    expect(paramPlainText(resolveParam('p0', ctx(chain)), LABELS).endsWith('p5')).toBe(true);
  });
});

describe('renderProseHtml', () => {
  it('keeps markup around an insert and marks the param with state and source', () => {
    const html = renderProseHtml(
      'Review **{{ insert: param, freq }} at least**.',
      ctx(
        [freq],
        [{ source: 'requirement', setParameters: [{ paramId: 'freq', values: ['monthly'] }] }],
      ),
      LABELS,
    );
    expect(html).toContain('<strong>');
    expect(html).toMatch(
      /<span class="control-param" data-testid="control-param" data-param-id="freq" data-param-state="value" data-param-source="requirement"[^>]*>monthly<\/span> at least<\/strong>/,
    );
  });

  it('escapes values and renders a placeholder label as inline markup', () => {
    const evil: Parameter = { id: 'e', values: ['<img src=x onerror=alert(1)>'] };
    const html = renderProseHtml(
      '{{ insert: param, e }} and {{ insert: param, who }}',
      ctx([evil, who]),
      LABELS,
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('data-param-state="placeholder"');
    expect(html).toContain('&lt; responsible <em>role</em> &gt;');
  });

  it('renders choices with the "one of" label and nested params', () => {
    const html = renderProseHtml('Do it {{ insert: param, freq }}.', ctx([freq]), LABELS);
    expect(html).toContain('data-param-state="choice"');
    expect(html).toContain('one of: monthly | yearly');
  });

  it('a param tooltip lists label, usage, choices, constraints and guidelines', () => {
    const p: Parameter = {
      id: 'x',
      label: 'Frequency',
      usage: 'How often',
      select: { choice: ['a', 'b'] },
      constraints: [{ description: 'At most yearly', tests: [{ expression: 'x <= 365' }] }],
      guidelines: [{ prose: 'Prefer monthly' }],
    };
    const tip = paramTooltipText(p, LABELS);
    for (const s of [
      'Frequency',
      'How often',
      'a | b',
      'At most yearly',
      'x <= 365',
      'Prefer monthly',
    ])
      expect(tip).toContain(s);
    expect(renderProseHtml('{{ insert: param, x }}', ctx([p]), LABELS)).toContain('title="');
  });
});

describe('buildStatementTree', () => {
  const control: Control = {
    id: 'ac-1',
    title: 'Policy',
    params: [who],
    parts: [
      {
        id: 'ac-1_smt',
        name: 'statement',
        prose: 'The organization:',
        parts: [
          {
            id: 'ac-1_smt.a',
            name: 'item',
            props: [{ name: 'label', value: 'a.' }],
            prose: 'Assigns {{ insert: param, who }};',
          },
          {
            id: 'ac-1_smt.b',
            name: 'item',
            prose: 'Reviews:',
            parts: [
              {
                id: 'ac-1_smt.b.1',
                name: 'item',
                props: [{ name: 'label', value: '1.' }],
                prose: 'yearly.',
              },
            ],
          },
        ],
      },
      { id: 'ac-1_gdn', name: 'guidance', prose: 'Not part of the statement.' },
    ],
  };

  it('returns the statement with nested items, labels (else id) and rendered prose', () => {
    const tree = buildStatementTree(
      control,
      [{ source: 'by-component', setParameters: [{ paramId: 'who', values: ['ISB'] }] }],
      LABELS,
    );
    expect(tree).toHaveLength(1);
    expect(tree[0]!.proseHtml).toBe('<p>The organization:</p>');
    expect(tree[0]!.children.map((c) => c.label)).toEqual(['a.', 'ac-1_smt.b']);
    expect(tree[0]!.children[0]!.proseHtml).toContain('>ISB</span>');
    expect(tree[0]!.children[1]!.children[0]!.label).toBe('1.');
  });

  it('a control without a statement yields an empty tree', () => {
    expect(buildStatementTree({ id: 'x', title: 'X' }, [], LABELS)).toEqual([]);
  });
});

describe('set-parameters merge constraints and guidelines (ADR-0050 §2 amended)', () => {
  it('appends both', () => {
    const c: Control = {
      id: 'c',
      title: 'C',
      params: [{ id: 'p', constraints: [{ description: 'one' }], guidelines: [{ prose: 'g1' }] }],
    };
    const r = applyProfileModify(new Map([['c', c]]), {
      setParameters: [
        { paramId: 'p', constraints: [{ description: 'two' }], guidelines: [{ prose: 'g2' }] },
      ],
    });
    const p = r.controlsById.get('c')!.params![0]!;
    expect(p.constraints).toEqual([{ description: 'one' }, { description: 'two' }]);
    expect(p.guidelines).toEqual([{ prose: 'g1' }, { prose: 'g2' }]);
  });
});
