/**
 * What the management sees of the risks (ADR-0115): how many stand in each field of the matrix before and after the measures, which stay above
 * the limit, the highest ones, and what waits for a decision. Decision IDs: ADR-0001, ADR-0115, ADR-0114. Covers TEST-DASH-12.
 */
import { describe, expect, it } from 'vitest';
import type { RiskRow } from '@/data/riskRows';
import { managementDecisions, matchesRiskFilter, riskFilterFrom, riskFilterParams, riskOverview } from '@/data/riskOverview';
import { riskLevel, type Impact, type Likelihood } from '@/models/riskLevel';

const rate = (likelihood: Likelihood, impact: Impact) => ({ likelihood, impact, level: riskLevel(likelihood, impact) });
let n = 0;
const row = (step: RiskRow['step'], before?: [Likelihood, Impact], after?: [Likelihood, Impact], over: Partial<RiskRow> = {}): RiskRow =>
  ({
    key: `k${++n}`, poam: 'p', number: `R-${n}`, title: `Risk ${n}`, system: 'ISMS', step, due: '', samePerson: false,
    facts: { by: '', description: '', threats: [], goals: [], inPlace: '', impactReason: '', measures: '', ...(before ? { rating: rate(...before) } : {}), ...(after ? { residual: rate(...after) } : {}) },
    ...over,
  }) as RiskRow;

describe('Risks for the management (TEST-DASH-12)', () => {
  const fire = row('treat', ['rare', 'existential'], ['rare', 'limited']);
  const virus = row('decide', ['frequent', 'existential'], ['frequent', 'considerable']);
  const old = row('approved', ['medium', 'limited']); // before v0.68.0 nobody rated what remains
  const rows = [old, fire, virus, row('rate'), row('closed', ['very-frequent', 'existential'])];
  const { active, unrated, before, after, above, highest } = riskOverview(rows, 'medium');

  it('counts each rated risk once in each picture; closed ones in none', () => {
    expect([active, unrated]).toEqual([4, 1]);
    expect(before.existential.rare).toEqual([fire]);
    expect(before.existential['very-frequent']).toEqual([]);
    expect(after.limited.rare).toEqual([fire]);
    expect(after.limited.medium).toEqual([old]);
    for (const picture of [before, after]) expect(Object.values(picture).flatMap((r) => Object.values(r)).flat()).toHaveLength(3);
  });

  it('above the limit is what remains, not what was; without a method nobody can say', () => {
    expect(above).toEqual([virus]);
    expect(riskOverview(rows, undefined).above).toBeUndefined();
  });

  it('the highest first, of the same level the one that stays higher; unrated ones are none', () => {
    const stays = row('treat', ['rare', 'existential'], ['rare', 'existential']);
    expect(riskOverview([old, fire, stays, virus], 'medium').highest).toEqual([virus, stays, fire, old]);
    expect(highest).toHaveLength(3);
  });

  it('a field of the matrix is a filter of the register, there and back', () => {
    const filter = { impact: 'limited', likelihood: 'rare', after: true } as const;
    const params = riskFilterParams({ cell: filter });
    expect(riskFilterFrom(new URLSearchParams(params))).toEqual({ cell: filter });
    expect(rows.filter((r) => matchesRiskFilter(r, { cell: filter }, 'medium'))).toEqual([fire]);
    expect(rows.filter((r) => matchesRiskFilter(r, { cell: { ...filter, after: false } }, 'medium'))).toEqual([]);
    expect(rows.filter((r) => matchesRiskFilter(r, { above: true }, 'medium'))).toEqual([virus]);
    const other = { ...fire, changed: [{ goal: 'integrity' as const, before: undefined, now: 'high' as const }] };
    expect([...rows, other].filter((r) => matchesRiskFilter(r, riskFilterFrom(new URLSearchParams(riskFilterParams({ changed: true }))), 'medium'))).toEqual([other]);
    expect(riskFilterFrom(new URLSearchParams('cell=nope.rare'))).toEqual({});
    expect(rows.filter((r) => matchesRiskFilter(r, {}, undefined))).toHaveLength(5);
  });

  it('names what waits, exceptions among it, and nothing that does not', () => {
    const waiting = managementDecisions({ rows: [...rows, row('review')], acceptable: 'medium', unmet: [{ poam: 'x', count: 2 }], method: 'changed', need: 'missing' });
    expect(waiting).toEqual([
      { id: 'risks', count: 1, exceptions: 1, to: '/risks?step=decide' },
      { id: 'unmet', count: 2, to: '/poams/x/risks' },
      { id: 'method', count: 1, to: '/risks?tab=method' },
      { id: 'need', count: 1, to: '/processes' },
      { id: 'review', count: 1, to: '/risks?step=review' },
    ]);
    expect(managementDecisions({ rows: [fire], acceptable: 'medium', unmet: [], method: 'valid', need: undefined })).toEqual([]);
    expect(managementDecisions({ rows: [], acceptable: undefined, unmet: [{ poam: 'x', count: 2 }, { poam: 'y', count: 3 }], method: undefined, need: undefined })).toEqual([{ id: 'unmet', count: 5, to: '/poams' }]);
  });
});
