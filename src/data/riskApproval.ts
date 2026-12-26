/**
 * What the management has to decide about unmet controls (ADR-0103; BSI 300-1, 2.11, 4.1.2 and annex 3). An unmet SOLLTE is not yet met
 * (`temporary`: a reason and a day) or will not be met (`permanent`: a risk analysis, submitted by the risk owner). Then the management
 * approves until a day or sends it back. A MUSS is only named: nobody can approve it. Everything stands in the risk's log and in OSCAL's own
 * fields; the step an action is at is worked out from them, never stored. O(items + log). Pure. Decision IDs: ADR-0103, ADR-0101.
 */
import { THREATS_CATALOG_URL } from '@/config';
import { UserError } from '@/models/appMessage';
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { isRealDay } from '@/models/day';
import type { Party, Prop } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, Risk, RiskCharacterization, RiskLogEntry } from '@/models/poam';
import { riskLevel, type Impact, type Likelihood, type RiskLevel, type Treatment } from '@/models/riskLevel';
import { TALOS_NS, TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import { MANAGEMENT, RISK_OWNER, signedBy } from './poamDecisions';
import { ACCEPTED, CLOSED, REQUESTED, addLogEntry, controlOfItem, itemState, lastAcceptance, loggedBy, poamItemKey, riskOf, setRiskStatus, withRisk } from './poamState';

export type NonFulfilment = 'temporary' | 'permanent';
/** What has to happen next. `inform`: a MUSS, which the management only has to know about. */
export type RiskStep = 'classify' | 'analyse' | 'decide' | 'approved' | 'inform';

export interface RiskCase {
  /** The key of the item. */
  key: string;
  controlId: string;
  title: string;
  step: RiskStep;
  kind?: NonFulfilment;
  /** Why it is not met. */
  reason: string;
  /** `YYYY-MM-DD`, '' when none. */
  due: string;
  approval?: { by: string; until: string; note: string; href: string };
  /** The risk owner who submitted it approved it as well. */
  samePerson: boolean;
  returned?: { by: string; reason: string };
  /** Accepted without the management, which holds until its end. */
  withoutManagement?: { by: string; until: string };
  /** It is a MUSS now, although somebody classified or accepted it. */
  voided: boolean;
}

export interface RiskAnalysis {
  /** The risk owner's name. */
  by: string;
  description: string;
  threats: string[];
  likelihood: Likelihood;
  impact: Impact;
  level: RiskLevel;
  treatment: Treatment;
  /** What is done instead. */
  measures: string;
}

const dayOf = (time: string | undefined) => (time ?? '').slice(0, 10);
const decisionOf = (entry: RiskLogEntry | undefined) => getTalosProp(entry?.props, TALOS_PROP.managementDecision);
const kindOf = (entry: RiskLogEntry | undefined) => getTalosProp(entry?.props, TALOS_PROP.nonFulfilment) as NonFulfilment | undefined;

/** `findLastIndex` of ES2023, which the TypeScript target lacks. */
function lastIndexWhere(entries: readonly RiskLogEntry[], matches: (entry: RiskLogEntry) => boolean): number {
  let i = entries.length - 1;
  while (i >= 0 && !matches(entries[i]!)) i--;
  return i;
}

/** What was said since the action was last closed: opened again, it is a new case. */
function history(risk: Risk | undefined) {
  const all = risk?.riskLog?.entries ?? [];
  const entries = all.slice(lastIndexWhere(all, (e) => e.statusChange === CLOSED) + 1);
  const said = lastIndexWhere(entries, (e) => kindOf(e) !== undefined);
  const decided = lastIndexWhere(entries, (e) => decisionOf(e) !== undefined);
  return {
    said: entries[said],
    /** Only what was decided about the last classification. */
    decision: decided > said ? entries[decided] : undefined,
  };
}

type State = Pick<RiskCase, 'step' | 'approval' | 'samePerson' | 'returned' | 'withoutManagement'>;

function stateOf(poam: PlanOfActionAndMilestones, risk: Risk | undefined, today: string): State {
  const { said, decision } = history(risk);
  const kind = kindOf(said);
  const accepted = itemState(risk, today) === 'accepted' ? lastAcceptance(risk) : undefined;
  const returned = decisionOf(decision) === 'returned' ? { returned: { by: loggedBy(poam, decision), reason: decision!.description ?? '' } } : {};
  const approvedBy = (entry: RiskLogEntry): State => ({
    step: 'approved',
    approval: { by: loggedBy(poam, entry), until: dayOf(entry.end), note: entry.description ?? '', href: entry.links?.[0]?.href ?? '' },
    samePerson: said?.loggedBy?.[0]?.partyUuid !== undefined && said.loggedBy[0].partyUuid === entry.loggedBy?.[0]?.partyUuid,
  });
  const waits = (step: RiskStep): State => ({
    step,
    samePerson: false,
    ...returned,
    ...(accepted && !decisionOf(accepted) ? { withoutManagement: { by: loggedBy(poam, accepted), until: dayOf(accepted.end) } } : {}),
  });

  if (kind === 'temporary') {
    const due = dayOf(risk?.deadline);
    if (!due || due < today || returned.returned) return waits('classify');
    return decision && due <= dayOf(decision.end) ? approvedBy(decision) : waits('decide');
  }
  if (risk?.status === REQUESTED && kind === 'permanent') return waits('decide');
  if (accepted && decision) return approvedBy(accepted);
  // Accepting it without the management said as well that it will not be met.
  return waits(kind === 'permanent' || accepted ? 'analyse' : 'classify');
}

/** The open actions BSI has a rule for, in the order of the document: each unmet SOLLTE and MUSS. */
export function riskCases(poam: PlanOfActionAndMilestones, { controlOf, today }: { controlOf: (id: string) => Control | undefined; today: string }): RiskCase[] {
  return poam.poamItems.flatMap((item, i): RiskCase[] => {
    const controlId = controlOfItem(item);
    const control = controlId ? controlOf(controlId) : undefined;
    const risk = riskOf(poam, item);
    if (!controlId || !control || risk?.status === CLOSED) return [];
    const verbs = attributeValues(control, 'modalVerb');
    const must = verbs.includes('MUSS');
    if (!must && !verbs.includes('SOLLTE')) return [];
    const { said } = history(risk);
    const kind = kindOf(said);
    const state: State = must ? { step: 'inform', samePerson: false } : stateOf(poam, risk, today);
    return [
      {
        key: poamItemKey(item, i),
        controlId,
        title: item.title,
        ...(kind ? { kind } : {}),
        reason: said?.remarks ?? '',
        due: dayOf(risk?.deadline),
        voided: must && (kind !== undefined || risk?.status === ACCEPTED || risk?.status === REQUESTED),
        ...state,
      },
    ];
  });
}

/** Copies `poam` once and changes the risks of these items. */
function changeRisks(poam: PlanOfActionAndMilestones, keys: readonly string[], change: (risk: Risk, next: PlanOfActionAndMilestones, key: string) => void): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  const wanted = new Set(keys);
  next.poamItems.forEach((item, i) => {
    const key = poamItemKey(item, i);
    if (wanted.has(key)) change(withRisk(next, item), next, key);
  });
  return next;
}

const at = (day: string) => `${day}T00:00:00Z`;
const endOf = (day: string) => `${day}T23:59:59Z`;

/** `due`: for a single one, and among several for those that have no due date ahead or that the management sent back. @throws UserError without a reason, or a day ahead for what is not yet met. */
export function classify(poam: PlanOfActionAndMilestones, keys: readonly string[], { kind, reason, due, day }: { kind: NonFulfilment; reason: string; due: string; day: string }): PlanOfActionAndMilestones {
  if (!reason.trim() || (kind === 'temporary' && (!isRealDay(due) || due < day))) throw new UserError('risk-classification-incomplete', {}, 'A reason is missing, or a day ahead.');
  return changeRisks(poam, keys, (risk) => {
    const entry = { title: kind === 'temporary' ? 'Not met yet' : 'Will not be met', remarks: reason.trim(), start: at(day), props: withTalosProp(undefined, TALOS_PROP.nonFulfilment, kind) };
    if (kind === 'temporary') {
      const returned = decisionOf(history(risk).decision) === 'returned';
      if (keys.length === 1 || returned || dayOf(risk.deadline) < day) risk.deadline = endOf(due);
      // It is worked on again: a risk that was accepted or submitted is not any more.
      if (risk.status === ACCEPTED || risk.status === REQUESTED) return setRiskStatus(risk, 'open', entry);
    }
    addLogEntry(risk, entry);
  });
}

const LEVEL_FACETS = ['likelihood', 'impact', 'level'] as const;
const isOwn = (c: RiskCharacterization) => c.facets.some((f) => f.system === TALOS_NS);
/** OSCAL's own name for what kind of response it is, in the namespace of NIST. */
const isType = (p: Prop) => p.name === 'type' && p.ns === undefined;
const threatUri = (id: string) => `${THREATS_CATALOG_URL}#${encodeURIComponent(id)}`;
const threatOf = (uri: string) => decodeURIComponent(uri.slice(uri.indexOf('#') + 1));

/** What was analysed; undefined if nobody did. */
export function analysisOf(poam: PlanOfActionAndMilestones, risk: Risk | undefined): RiskAnalysis | undefined {
  const rating = risk?.characterizations?.find(isOwn);
  if (!risk || !rating) return undefined;
  const facet = (name: (typeof LEVEL_FACETS)[number]) => rating.facets.find((f) => f.name === name && f.system === TALOS_NS)?.value;
  const response = risk.remediations?.[0];
  return {
    by: poam.metadata.parties?.find((p) => p.uuid === rating.origin.actors[0]?.actorUuid)?.name ?? '',
    description: risk.statement,
    threats: (risk.threatIds ?? []).filter((x) => x.id.includes('#')).map((x) => threatOf(x.id)),
    likelihood: facet('likelihood') as Likelihood,
    impact: facet('impact') as Impact,
    level: facet('level') as RiskLevel,
    treatment: response?.props?.find(isType)?.value as Treatment,
    measures: response?.description ?? '',
  };
}

export type AnalysisInput = Omit<RiskAnalysis, 'by' | 'level' | 'threats'> & { by: Party; threats: readonly string[]; day: string };

/** Writes the analysis and submits it to the management. @throws UserError when something is missing or the control is only not met yet. */
export function analyse(poam: PlanOfActionAndMilestones, key: string, input: AnalysisInput): PlanOfActionAndMilestones {
  const { by, description, threats, likelihood, impact, treatment, measures, day } = input;
  if (!by.name?.trim() || !description.trim() || (treatment !== 'accept' && !measures.trim()))
    throw new UserError('risk-analysis-incomplete', {}, 'The risk owner, the description or the measures are missing.');
  return changeRisks(poam, [key], (risk, next) => {
    const { said } = history(risk);
    if (kindOf(said) === 'temporary' || (!said && !lastAcceptance(risk))) throw new UserError('risk-not-permanent', {}, 'Only what will not be met is analysed.');
    const signed = signedBy(next, by, RISK_OWNER);
    risk.statement = description.trim();
    if (threats.length > 0) risk.threatIds = threats.map((id) => ({ system: THREATS_CATALOG_URL, id: threatUri(id) }));
    else delete risk.threatIds;
    const values = { likelihood, impact, level: riskLevel(likelihood, impact) };
    risk.characterizations = [
      ...(risk.characterizations ?? []).filter((c) => !isOwn(c)),
      { origin: { actors: [{ type: 'party', actorUuid: signed[0]!.partyUuid }] }, facets: LEVEL_FACETS.map((name) => ({ name, system: TALOS_NS, value: values[name] })) },
    ];
    const response = (risk.remediations ??= [{ uuid: globalThis.crypto.randomUUID(), lifecycle: 'planned', title: `Remediation: ${risk.title}`, description: '' }])[0]!;
    response.description = measures.trim();
    response.props = [...(response.props ?? []).filter((p) => !isType(p)), { name: 'type', value: treatment }];
    setRiskStatus(risk, REQUESTED, {
      title: 'Submitted to the management',
      start: at(day),
      loggedBy: signed,
      props: withTalosProp(undefined, TALOS_PROP.nonFulfilment, 'permanent'),
      remarks: said?.remarks ?? lastAcceptance(risk)?.description,
    });
  });
}

export interface ApprovalInput {
  by: Party;
  /** For what will not be met; what is not yet met is approved until its due date. */
  until: string;
  note: string;
  /** Where the signed decision is. */
  href: string;
  day: string;
  controlOf: (id: string) => Control | undefined;
}

/** Those of `keys` that wait for the management. @throws UserError when there are none. */
function waiting(poam: PlanOfActionAndMilestones, keys: readonly string[], controlOf: ApprovalInput['controlOf'], day: string): Map<string, RiskCase> {
  const chosen = new Set(keys);
  const found = new Map(riskCases(poam, { controlOf, today: day }).filter((c) => c.step === 'decide' && chosen.has(c.key)).map((c) => [c.key, c]));
  if (found.size === 0) throw new UserError('risk-not-waiting', {}, 'None of them waits for a decision.');
  return found;
}

/** Leaves out what does not wait any more. @throws UserError without a person, or a later day for what will not be met. */
export function approve(poam: PlanOfActionAndMilestones, keys: readonly string[], { by, until, note, href, day, controlOf }: ApprovalInput): PlanOfActionAndMilestones {
  const cases = waiting(poam, keys, controlOf, day);
  const permanent = [...cases.values()].some((c) => c.kind === 'permanent');
  if (!by.name?.trim() || (permanent && (!isRealDay(until) || until <= day))) throw new UserError('risk-approval-incomplete', {}, 'The person or a later day is missing.');
  return changeRisks(poam, [...cases.keys()], (risk, next, key) => {
    const entry = {
      title: 'Approved by the management',
      ...(note.trim() ? { description: note.trim() } : {}),
      ...(href.trim() ? { links: [{ href: href.trim(), rel: 'evidence' }] } : {}),
      start: at(day),
      loggedBy: signedBy(next, by, MANAGEMENT),
      props: withTalosProp(undefined, TALOS_PROP.managementDecision, 'approved'),
    };
    if (cases.get(key)!.kind === 'permanent') setRiskStatus(risk, ACCEPTED, { ...entry, remarks: cases.get(key)!.reason, end: endOf(until) });
    else addLogEntry(risk, { ...entry, end: risk.deadline! });
  });
}

/** @throws UserError without a person or a reason. */
export function sendBack(poam: PlanOfActionAndMilestones, keys: readonly string[], { by, reason, day, controlOf }: Pick<ApprovalInput, 'by' | 'day' | 'controlOf'> & { reason: string }): PlanOfActionAndMilestones {
  if (!by.name?.trim() || !reason.trim()) throw new UserError('risk-return-incomplete', {}, 'The person or the reason is missing.');
  const cases = waiting(poam, keys, controlOf, day);
  return changeRisks(poam, [...cases.keys()], (risk, next, key) => {
    const entry = { title: 'Sent back by the management', description: reason.trim(), start: at(day), loggedBy: signedBy(next, by, MANAGEMENT), props: withTalosProp(undefined, TALOS_PROP.managementDecision, 'returned') };
    if (cases.get(key)!.kind === 'permanent') setRiskStatus(risk, 'open', entry);
    else addLogEntry(risk, entry);
  });
}
