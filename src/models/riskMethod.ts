/**
 * How an institution assesses and treats risks (ADR-0114 §1; BSI 300-1, annex 3, 1–8 and 10): its texts, the names and criteria of the four
 * grades, the matrix, and the highest level it can accept. TALOS properties in `system-characteristics` of the SSP of the ISMS, one for each
 * text, grade and row, so that people can read them in the document. Pure. Decision IDs: ADR-0114, ADR-0044.
 */
import { UserError } from './appMessage';
import { fnv1a } from './contentHash';
import type { Prop } from './oscalBase';
import { IMPACTS, LIKELIHOODS, RISK_LEVELS, isAbove, type Impact, type Likelihood, type RiskLevel, type RiskMatrix } from './riskLevel';
import type { SystemSecurityPlan } from './ssp';
import { TALOS_NS, TALOS_PROP, isTalosProp, type TalosPropName } from './talosProps';

/** What BSI wants to be written down, with the title it has in the document (not translated). */
const TITLES = {
  assessment: 'Identification and assessment of risks',
  treatment: 'Treatment of risks',
  basis: 'Basis for finding risks',
  roles: 'Roles and their powers',
  appetite: 'Risk appetite',
  acceptance: 'Acceptance criteria',
} as const;
export type MethodText = keyof typeof TITLES;
export const METHOD_TEXTS = Object.keys(TITLES) as MethodText[];

export interface Grade {
  name: string;
  /** When it is chosen. */
  criterion: string;
}

export interface RiskMethod {
  texts: Record<MethodText, string>;
  likelihood: Record<Likelihood, Grade>;
  impact: Record<Impact, Grade>;
  levels: Record<RiskLevel, string>;
  matrix: RiskMatrix;
  /** The highest level that meets the acceptance criteria. */
  acceptable: RiskLevel;
}

const { methodText, methodLikelihood, methodImpact, methodLevel, methodMatrix, methodAcceptable } = TALOS_PROP;
const OWN: readonly TalosPropName[] = [methodText, methodLikelihood, methodImpact, methodLevel, methodMatrix, methodAcceptable];
const isOwn = (p: Prop) => OWN.some((name) => isTalosProp(p, name));
const isLevel = (text: string | undefined): text is RiskLevel => (RISK_LEVELS as readonly (string | undefined)[]).includes(text);

/** Undefined when there is none, or when a grade or a row is missing: half a scale rates nothing. */
export function methodOf(ssp: Pick<SystemSecurityPlan, 'systemCharacteristics'>): RiskMethod | undefined {
  const own = (ssp.systemCharacteristics?.props ?? []).filter(isOwn);
  const find = (name: TalosPropName, id?: string) => own.find((p) => p.name === name && p.class === id);
  const grades = <T extends string>(name: TalosPropName, ids: readonly T[]) =>
    ids.every((id) => find(name, id)) ? (Object.fromEntries(ids.map((id) => [id, { name: find(name, id)!.value, criterion: find(name, id)!.remarks ?? '' }])) as Record<T, Grade>) : undefined;
  const [likelihood, impact, levels] = [grades(methodLikelihood, LIKELIHOODS), grades(methodImpact, IMPACTS), grades(methodLevel, RISK_LEVELS)];
  const rows = IMPACTS.map((id) => (find(methodMatrix, id)?.value ?? '').split(' '));
  const acceptable = find(methodAcceptable)?.value;
  if (!likelihood || !impact || !levels || !isLevel(acceptable) || !rows.every((row) => row.length === LIKELIHOODS.length && row.every(isLevel))) return undefined;
  return {
    texts: Object.fromEntries(METHOD_TEXTS.map((id) => [id, find(methodText, id)?.remarks ?? ''])) as RiskMethod['texts'],
    likelihood,
    impact,
    levels: Object.fromEntries(RISK_LEVELS.map((id) => [id, levels[id].name])) as RiskMethod['levels'],
    matrix: Object.fromEntries(IMPACTS.map((id, i) => [id, rows[i]])) as unknown as RiskMatrix,
    acceptable,
  };
}

/** The management can only approve it with all of them. */
export const missingTexts = ({ texts }: RiskMethod): MethodText[] => METHOD_TEXTS.filter((id) => !texts[id].trim());

/** Rows in which more likelihood, or more impact than in the row before, gives less risk. */
export function matrixProblems(matrix: RiskMatrix): Impact[] {
  return IMPACTS.filter((impact, i) =>
    matrix[impact].some((level, j) => {
      const [left, before] = [matrix[impact][j - 1], i > 0 ? matrix[IMPACTS[i - 1]!][j] : undefined];
      return (left && isAbove(left, level)) || (before && isAbove(before, level));
    }),
  );
}

export const hasAllNames = ({ likelihood, impact, levels }: RiskMethod): boolean =>
  [...Object.values(likelihood), ...Object.values(impact)].every((g) => g.name.trim()) && Object.values(levels).every((name) => name.trim());

/** @throws UserError when a grade has no name, or the matrix falls. */
export function withMethod(ssp: SystemSecurityPlan, method: RiskMethod): SystemSecurityPlan {
  if (!hasAllNames(method)) throw new UserError('risk-method-names', {}, 'Each grade needs a name.');
  if (matrixProblems(method.matrix).length > 0) throw new UserError('risk-method-matrix', {}, 'More likelihood or more impact can not mean less risk.');
  const prop = (name: TalosPropName, id: string | undefined, value: string, remarks = ''): Prop => ({
    name, ns: TALOS_NS, value: value.trim(), ...(id ? { class: id } : {}), ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
  });
  const props = [
    ...(ssp.systemCharacteristics.props ?? []).filter((p) => !isOwn(p)),
    ...METHOD_TEXTS.filter((id) => method.texts[id].trim()).map((id) => prop(methodText, id, TITLES[id], method.texts[id])),
    ...LIKELIHOODS.map((id) => prop(methodLikelihood, id, method.likelihood[id].name, method.likelihood[id].criterion)),
    ...IMPACTS.map((id) => prop(methodImpact, id, method.impact[id].name, method.impact[id].criterion)),
    ...RISK_LEVELS.map((id) => prop(methodLevel, id, method.levels[id])),
    ...IMPACTS.map((id) => prop(methodMatrix, id, method.matrix[id].join(' '))),
    prop(methodAcceptable, undefined, method.acceptable),
  ];
  return { ...ssp, systemCharacteristics: { ...ssp.systemCharacteristics, props } };
}

/** The same for the same content: what an approval was given for. */
export const methodDigest = ({ texts, likelihood, impact, levels, matrix, acceptable }: RiskMethod): string =>
  fnv1a(JSON.stringify([
    METHOD_TEXTS.map((id) => texts[id].trim()),
    LIKELIHOODS.map((id) => [likelihood[id].name.trim(), likelihood[id].criterion.trim()]),
    IMPACTS.map((id) => [impact[id].name.trim(), impact[id].criterion.trim(), matrix[id]]),
    RISK_LEVELS.map((id) => levels[id].trim()),
    acceptable,
  ]));
