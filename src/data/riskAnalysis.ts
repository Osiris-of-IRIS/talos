/**
 * The analysis of a risk in OSCAL's own fields, for unmet controls (`riskApproval.ts`) and for the register (`riskRegister.ts`): threats, goals,
 * what is in place (`mitigating-factors`), how likely and how bad before and after the treatment (`characterizations`, whose facets are `initial`
 * or `adjusted`), the measures. And its history. Pure. Decision IDs: ADR-0103, ADR-0114.
 */
import { THREATS_CATALOG_URL } from '@/config';
import { UserError } from '@/models/appMessage';
import { GOALS, needByGoal, type Goal, type NeedByGoal } from '@/models/businessProcess';
import { isRealDay } from '@/models/day';
import type { Party, Prop } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, PoamItem, Risk, RiskCharacterization, RiskLogEntry } from '@/models/poam';
import { peopleOf } from '@/models/responsible';
import { BSI_MATRIX, isAbove, riskLevel, type Impact, type Likelihood, type RiskLevel, type RiskMatrix, type Treatment } from '@/models/riskLevel';
import { RISK_OWNER, signedBy } from '@/models/signed';
import { TALOS_NS, TALOS_PROP, getTalosProp, isTalosProp, withTalosProp, withoutTalosProp } from '@/models/talosProps';
import { CLOSED, plannedRemediation, poamItemKey, riskOf, withRisk } from './poamState';

export interface RiskRating {
  likelihood: Likelihood;
  impact: Impact;
  level: RiskLevel;
}

export interface RiskAnalysis extends RiskRating {
  /** The risk owner's name. */
  by: string;
  description: string;
  threats: string[];
  /** Absent before v0.68.0, as is what follows from the treatment and why the impact is that high. */
  goals: Goal[];
  /** Measures that are there or planned. */
  inPlace: string;
  impactReason: string;
  treatment: Treatment;
  measures: string;
  /** What remains after the treatment. */
  residual?: RiskRating;
  /** Lower numbers first. */
  priority?: number;
}
/** What is known so far. */
export type RiskFacts = Omit<RiskAnalysis, 'level' | 'likelihood' | 'impact' | 'treatment'> & Partial<Pick<RiskAnalysis, 'likelihood' | 'impact' | 'treatment'>> & { rating?: RiskRating };

/** What a form holds; '' = not chosen yet. */
export interface AnalysisInput {
  title: string;
  by: Party;
  description: string;
  threats: readonly string[];
  goals: readonly Goal[];
  inPlace: string;
  likelihood: Likelihood | '';
  impact: Impact | '';
  impactReason: string;
  treatment: Treatment | '';
  measures: string;
  /** `YYYY-MM-DD` */
  due: string;
  residualLikelihood: Likelihood | '';
  residualImpact: Impact | '';
  priority?: number;
}

export type MissingPart = 'owner' | 'description' | 'goals' | 'likelihood' | 'impact' | 'impactReason' | 'treatment' | 'measures' | 'due' | 'residual';

/** What BSI asks for and the form lacks (300-1, annex 3, 14–25). `needsDue`: false where the action has its own due date. */
export function missingInAnalysis(input: Omit<AnalysisInput, 'title'>, { needsDue }: { needsDue: boolean }): MissingPart[] {
  const treated = input.treatment !== '' && input.treatment !== 'accept';
  const parts: [MissingPart, boolean][] = [
    ['owner', !input.by.name?.trim()],
    ['description', !input.description.trim()],
    ['goals', input.goals.length === 0],
    ['likelihood', !input.likelihood],
    ['impact', !input.impact],
    ['impactReason', !input.impactReason.trim()],
    ['treatment', !input.treatment],
    ['measures', treated && !input.measures.trim()],
    ['due', treated && needsDue && !isRealDay(input.due)],
    ['residual', treated && (!input.residualLikelihood || !input.residualImpact)],
  ];
  return parts.flatMap(([part, missing]) => (missing ? [part] : []));
}

/** OSCAL's own name for what kind of response it is, in the namespace of NIST; likewise the priority of a risk and the state of a facet. */
const isNist = (name: string) => (p: Prop) => p.name === name && p.ns === undefined;
const isType = isNist('type');
const isPriority = isNist('priority');
const threatUri = (id: string) => `${THREATS_CATALOG_URL}#${encodeURIComponent(id)}`;
const threatOf = (uri: string) => decodeURIComponent(uri.slice(uri.indexOf('#') + 1));

type State = 'initial' | 'adjusted';
const isOwn = (c: RiskCharacterization) => c.facets.some((f) => f.system === TALOS_NS);
/** One without a state is from before v0.68.0, when there was only the first rating. */
const stateOf = (c: RiskCharacterization): State => (c.facets.some((f) => f.props?.some((p) => isNist('state')(p) && p.value === 'adjusted')) ? 'adjusted' : 'initial');
const facetOf = (c: RiskCharacterization | undefined, name: string) => c?.facets.find((f) => f.name === name && f.system === TALOS_NS);

function ratingOf(c: RiskCharacterization | undefined): RiskRating | undefined {
  const [likelihood, impact, level] = ['likelihood', 'impact', 'level'].map((name) => facetOf(c, name)?.value);
  return likelihood && impact && level ? { likelihood: likelihood as Likelihood, impact: impact as Impact, level: level as RiskLevel } : undefined;
}

const ownerTask = (risk: Risk) => risk.remediations?.[0]?.tasks?.[0]?.responsibleRoles?.find((r) => r.roleId === RISK_OWNER);

export function riskFacts(poam: PlanOfActionAndMilestones, risk: Risk): RiskFacts {
  const own = (state: State) => risk.characterizations?.find((c) => isOwn(c) && stateOf(c) === state);
  const [first, after] = [own('initial'), own('adjusted')];
  const [rating, residual] = [ratingOf(first), ratingOf(after)];
  const [response] = risk.remediations ?? [];
  const owner = ownerTask(risk);
  const named = owner && peopleOf({ metadata: poam.metadata, list: [owner] }, owner)[0]?.name;
  const goals = new Set((risk.props ?? []).filter((p) => isTalosProp(p, TALOS_PROP.protectionGoal)).map((p) => p.value));
  const priority = Number(risk.props?.find(isPriority)?.value);
  const [likelihood, impact, treatment] = [facetOf(first, 'likelihood')?.value, facetOf(first, 'impact')?.value, response?.props?.find(isType)?.value];
  return {
    by: poam.metadata.parties?.find((p) => p.uuid === first?.origin.actors[0]?.actorUuid)?.name ?? named ?? '',
    description: risk.statement,
    threats: (risk.threatIds ?? []).filter((x) => x.id.includes('#')).map((x) => threatOf(x.id)),
    goals: GOALS.filter((g) => goals.has(g)),
    inPlace: risk.mitigatingFactors?.find((m) => getTalosProp(m.props, TALOS_PROP.measuresInPlace))?.description ?? '',
    impactReason: facetOf(first, 'impact')?.remarks ?? '',
    measures: response?.description ?? '',
    ...(likelihood ? { likelihood: likelihood as Likelihood } : {}),
    ...(impact ? { impact: impact as Impact } : {}),
    ...(treatment ? { treatment: treatment as Treatment } : {}),
    ...(rating ? { rating } : {}),
    ...(residual ? { residual } : {}),
    ...(Number.isInteger(priority) && priority > 0 ? { priority } : {}),
  };
}

/** What remains after the treatment. */
export const remainingLevel = ({ rating, residual }: Pick<RiskFacts, 'rating' | 'residual'>): RiskLevel | undefined => residual?.level ?? rating?.level;
/** It does not meet the acceptance criteria, so only the management can let it be (annex 3, 27). */
export const isException = (facts: Pick<RiskFacts, 'rating' | 'residual'>, acceptable: RiskLevel | undefined): boolean => {
  const level = remainingLevel(facts);
  return level !== undefined && acceptable !== undefined && isAbove(level, acceptable);
};

/** What was analysed; undefined if nobody did. */
export function analysisOf(poam: PlanOfActionAndMilestones, risk: Risk | undefined): RiskAnalysis | undefined {
  const { rating, treatment, ...facts } = risk ? riskFacts(poam, risk) : ({} as RiskFacts);
  return rating ? { ...facts, ...rating, treatment: treatment as Treatment } : undefined;
}

/** Writes what is there; what others wrote beside it stays. Changes `poam` and `risk`. @throws UserError for a rating without somebody who rates. */
export function writeAnalysis(poam: PlanOfActionAndMilestones, risk: Risk, input: Omit<AnalysisInput, 'title'>, matrix: RiskMatrix = BSI_MATRIX): void {
  const { threats, goals, treatment, likelihood, impact, priority } = input;
  risk.statement = input.description.trim();
  if (threats.length > 0) risk.threatIds = threats.map((id) => ({ system: THREATS_CATALOG_URL, id: threatUri(id) }));
  else delete risk.threatIds;

  const props: Prop[] = [
    ...withoutTalosProp(risk.props, TALOS_PROP.protectionGoal).filter((p) => !isPriority(p)),
    ...GOALS.filter((g) => goals.includes(g)).map((value) => ({ name: TALOS_PROP.protectionGoal, ns: TALOS_NS, value })),
    ...(priority ? [{ name: 'priority', value: String(priority) }] : []),
  ];
  if (props.length > 0) risk.props = props;
  else delete risk.props;

  const factors = (risk.mitigatingFactors ?? []).filter((m) => !getTalosProp(m.props, TALOS_PROP.measuresInPlace));
  if (input.inPlace.trim()) factors.push({ uuid: globalThis.crypto.randomUUID(), description: input.inPlace.trim(), props: withTalosProp(undefined, TALOS_PROP.measuresInPlace, 'yes') });
  if (factors.length > 0) risk.mitigatingFactors = factors;
  else delete risk.mitigatingFactors;

  const ratings = (risk.characterizations ?? []).filter((c) => !isOwn(c));
  const rate = (state: State, l: Likelihood | '', i: Impact | '', reason = '') => {
    if (!l && !i) return;
    if (!input.by.name?.trim()) throw new UserError('risk-owner-missing', {}, 'Nobody is named who rates the risk.');
    const facet = (name: string, value: string, remarks?: string) => ({ name, system: TALOS_NS, value, props: [{ name: 'state', value: state }], ...(remarks ? { remarks } : {}) });
    const [signed] = signedBy(poam, input.by, RISK_OWNER);
    ratings.push({
      origin: { actors: [{ type: 'party', actorUuid: signed!.partyUuid }] },
      facets: [...(l ? [facet('likelihood', l)] : []), ...(i ? [facet('impact', i, reason.trim())] : []), ...(l && i ? [facet('level', riskLevel(l, i, matrix))] : [])],
    });
  };
  rate('initial', likelihood, impact, input.impactReason);
  if (treatment === 'accept') rate('adjusted', likelihood, impact);
  else rate('adjusted', input.residualLikelihood, input.residualImpact);
  if (ratings.length > 0) risk.characterizations = ratings;
  else delete risk.characterizations;

  const response = (risk.remediations ??= [plannedRemediation(risk.title)])[0]!;
  response.description = input.measures.trim();
  response.props = [...(response.props ?? []).filter((p) => !isType(p)), ...(treatment ? [{ name: 'type', value: treatment }] : [])];
  if (response.props.length === 0) delete response.props;
}

/** Stands for a goal nobody has decided about. */
const OPEN = 'open';

export interface Submission {
  day: string;
  /** The institution's own; BSI's if absent. */
  matrix?: RiskMatrix;
  /** Of the process or asset, as it is now. */
  need?: NeedByGoal;
}

/** What to write into the log when the risk owner hands it to the management; with measures they authorize the plan (annex 3, 31). Changes `poam`. */
export const submission = (poam: PlanOfActionAndMilestones, { by, treatment }: Pick<AnalysisInput, 'by' | 'treatment'>, day: string, need?: NeedByGoal) => {
  const props = [
    ...(treatment === 'accept' ? [] : withTalosProp(undefined, TALOS_PROP.planAuthorized, 'yes')),
    ...(need ? withTalosProp(undefined, TALOS_PROP.subjectNeed, GOALS.map((g) => need[g] ?? OPEN).join(' ')) : []),
  ];
  return {
  title: treatment === 'accept' ? 'Submitted to the management' : 'Plan of measures authorized and submitted to the management',
  start: startOf(day),
  loggedBy: signedBy(poam, by, RISK_OWNER),
  ...(props.length > 0 ? { props } : {}),
  };
};

/** What a submission says about the need of its subject; undefined for one that says nothing. */
export function needAtSubmission(entry: RiskLogEntry | undefined): NeedByGoal | undefined {
  const words = getTalosProp(entry?.props, TALOS_PROP.subjectNeed)?.split(' ');
  return words && needByGoal((g) => { const word = words[GOALS.indexOf(g)]; return word === 'normal' || word === 'high' ? word : undefined; });
}

/** `findLastIndex` of ES2023, which the TypeScript target lacks. */
export function lastIndexWhere(entries: readonly RiskLogEntry[], matches: (entry: RiskLogEntry) => boolean): number {
  let i = entries.length - 1;
  while (i >= 0 && !matches(entries[i]!)) i--;
  return i;
}

/** What was said since the risk was last closed: opened again, it is a new case. */
export function currentEntries(risk: Risk | undefined): readonly RiskLogEntry[] {
  const all = risk?.riskLog?.entries ?? [];
  return all.slice(lastIndexWhere(all, (e) => e.statusChange === CLOSED) + 1);
}

export const decisionOf = (entry: RiskLogEntry | undefined) => getTalosProp(entry?.props, TALOS_PROP.managementDecision);

/** Copies `poam` once and changes the risks of these items. */
export function changeRisks(poam: PlanOfActionAndMilestones, keys: readonly string[], change: (risk: Risk, next: PlanOfActionAndMilestones, key: string, item: PoamItem) => void): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  const wanted = new Set(keys);
  next.poamItems.forEach((item, i) => {
    const key = poamItemKey(item, i);
    if (wanted.has(key)) change(withRisk(next, item), next, key, item);
  });
  return next;
}

export const riskOfKey = (poam: PlanOfActionAndMilestones, key: string): Risk | undefined => {
  const item = poam.poamItems.find((it, i) => poamItemKey(it, i) === key);
  return item && riskOf(poam, item);
};

export const dayOf = (time: string | undefined): string => (time ?? '').slice(0, 10);
export const startOf = (day: string): string => `${day}T00:00:00Z`;
export const endOf = (day: string): string => `${day}T23:59:59Z`;
