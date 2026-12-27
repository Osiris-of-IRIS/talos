/**
 * The risks as the management sees them (ADR-0115 §3): the matrix before and after the measures, what stays above the limit, the highest ones,
 * and what waits for a decision. Each figure is a filter of the register too, so both show the same. O(risks). Pure.
 * Decision IDs: ADR-0115, ADR-0114, ADR-0103.
 */
import type { ApprovalState } from '@/models/managementApproval';
import { IMPACTS, LIKELIHOODS, RISK_LEVELS, type Impact, type Likelihood, type RiskLevel } from '@/models/riskLevel';
import { isException, remainingLevel, type RiskFacts, type RiskRating } from './riskAnalysis';
import type { RiskRow } from './riskRows';

export type RiskMatrixCells = Record<Impact, Record<Likelihood, RiskRow[]>>;

export interface RiskOverview {
  /** All that are not closed. */
  active: number;
  /** Active ones nobody has rated yet: in no picture. */
  unrated: number;
  before: RiskMatrixCells;
  after: RiskMatrixCells;
  /** What remains is above the limit; undefined without a method, as nobody has said a limit. */
  above?: RiskRow[];
  /** The highest first; only rated ones. */
  highest: RiskRow[];
}

const each = <T extends string, V>(ids: readonly T[], valueOf: (id: T) => V) => Object.fromEntries(ids.map((id) => [id, valueOf(id)])) as Record<T, V>;
/** An analysis from before v0.68.0 does not say what remains: then it is what was there. */
const ratingOf = ({ rating, residual }: Pick<RiskFacts, 'rating' | 'residual'>, after: boolean): RiskRating | undefined => (after ? (residual ?? rating) : rating);

function matrixOf(rows: readonly RiskRow[], after: boolean): RiskMatrixCells {
  const cells = each(IMPACTS, () => each(LIKELIHOODS, (): RiskRow[] => []));
  for (const row of rows) {
    const rating = ratingOf(row.facts, after);
    if (rating) cells[rating.impact][rating.likelihood].push(row);
  }
  return cells;
}

/** `acceptable`: the highest level that meets the acceptance criteria. */
export function riskOverview(rows: readonly RiskRow[], acceptable: RiskLevel | undefined): RiskOverview {
  const active = rows.filter((r) => r.step !== 'closed');
  const rated = active.filter((r) => r.facts.rating);
  const rank = (level: RiskLevel | undefined) => (level ? RISK_LEVELS.indexOf(level) : -1);
  return {
    active: active.length,
    unrated: active.length - rated.length,
    before: matrixOf(active, false),
    after: matrixOf(active, true),
    ...(acceptable ? { above: rated.filter((r) => isException(r.facts, acceptable)) } : {}),
    highest: [...rated].sort((a, b) => rank(b.facts.rating!.level) - rank(a.facts.rating!.level) || rank(remainingLevel(b.facts)) - rank(remainingLevel(a.facts))),
  };
}

export interface RiskFilter {
  /** A field of the matrix, before or after the measures. */
  cell?: { impact: Impact; likelihood: Likelihood; after: boolean };
  /** Only what remains above the limit. */
  above?: true;
  /** Only those whose process or asset has another need now. */
  changed?: true;
}

export function riskFilterParams({ cell, above, changed }: RiskFilter): Record<string, string> {
  return { ...(cell ? { cell: `${cell.impact}.${cell.likelihood}`, ...(cell.after ? { after: '1' } : {}) } : {}), ...(above ? { above: '1' } : {}), ...(changed ? { changed: '1' } : {}) };
}

/** What it does not know in the address is no filter. */
export function riskFilterFrom(params: URLSearchParams): RiskFilter {
  const [i, l] = (params.get('cell') ?? '').split('.');
  const [impact, likelihood] = [IMPACTS.find((x) => x === i), LIKELIHOODS.find((x) => x === l)];
  return { ...(impact && likelihood ? { cell: { impact, likelihood, after: params.get('after') === '1' } } : {}), ...(params.get('above') === '1' ? { above: true as const } : {}), ...(params.get('changed') === '1' ? { changed: true as const } : {}) };
}

export function matchesRiskFilter({ facts, step, changed: differences = [] }: RiskRow, { cell, above, changed }: RiskFilter, acceptable: RiskLevel | undefined): boolean {
  if ((cell || above) && step === 'closed') return false;
  const rating = cell && ratingOf(facts, cell.after);
  return (!cell || (rating?.impact === cell.impact && rating.likelihood === cell.likelihood)) && (!above || isException(facts, acceptable)) && (!changed || differences.length > 0);
}

export interface Waiting {
  /** `risks`: of the register. `unmet`: SOLLTE that are not met yet. `method`, `need`: approved as a whole. `review`: an approval has ended. */
  id: 'risks' | 'unmet' | 'method' | 'need' | 'review';
  count: number;
  /** How many of the risks are above the limit. */
  exceptions?: number;
  to: string;
}

interface WaitingParams {
  rows: readonly RiskRow[];
  acceptable: RiskLevel | undefined;
  /** By POA&M: what is not met yet and waits for the approval. */
  unmet: readonly { poam: string; count: number }[];
  /** Undefined where there is nothing to approve. */
  method: ApprovalState | undefined;
  need: ApprovalState | undefined;
}

/** What the management has to decide, and what it has to look at again. */
export function managementDecisions({ rows, acceptable, unmet, method, need }: WaitingParams): Waiting[] {
  const decide = rows.filter((r) => r.step === 'decide');
  const exceptions = decide.filter((r) => isException(r.facts, acceptable)).length;
  const open = (state: ApprovalState | undefined) => Number(state !== undefined && state !== 'valid');
  const all: Waiting[] = [
    { id: 'risks', count: decide.length, ...(exceptions > 0 ? { exceptions } : {}), to: '/risks?step=decide' },
    { id: 'unmet', count: unmet.reduce((n, u) => n + u.count, 0), to: unmet.length === 1 ? `/poams/${unmet[0]!.poam}/risks` : '/poams' },
    { id: 'method', count: open(method), to: '/risks?tab=method' },
    { id: 'need', count: open(need), to: '/processes' },
    { id: 'review', count: rows.filter((r) => r.step === 'review').length, to: '/risks?step=review' },
  ];
  return all.filter((w) => w.count > 0);
}
