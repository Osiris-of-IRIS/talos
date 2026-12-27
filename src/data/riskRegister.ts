/**
 * The risks of business processes and assets (ADR-0114 §3–§6; BSI 300-1, annex 3): items of the POA&M of the ISMS, each with a number and
 * what it is about. The risk owner rates it and authorizes the measures, the management approves what remains until a day. Where a risk stands
 * is worked out from its status and log, never stored. Risks of unmet controls: `riskApproval.ts`. O(items + log). Pure.
 * Decision IDs: ADR-0114, ADR-0103, ADR-0101.
 */
import { UserError } from '@/models/appMessage';
import { isRealDay } from '@/models/day';
import { GOALS, type Goal, type Need, type NeedByGoal } from '@/models/businessProcess';
import type { Party, Prop } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones, PoamItem, Risk, RiskLogEntry } from '@/models/poam';
import { changeResponsible } from '@/models/responsible';
import type { RiskLevel, RiskMatrix } from '@/models/riskLevel';
import { MANAGEMENT, RISK_OWNER, signedBy } from '@/models/signed';
import { TALOS_NS, TALOS_PROP, getTalosProp, isTalosProp, withTalosProp } from '@/models/talosProps';
import { closeItem, type Proof } from './poamDecisions';
import { ACCEPTED, CLOSED, REQUESTED, loggedBy, plannedRemediation, poamItemKey, riskNumberOf, setRiskStatus } from './poamState';
import { changeRisks, currentEntries, dayOf, decisionOf, endOf, isException, lastIndexWhere, missingInAnalysis, needAtSubmission, riskFacts, riskOfKey, startOf, submission, writeAnalysis, type AnalysisInput, type RiskFacts, type Submission } from './riskAnalysis';

/** Approved, and the measures are still to do. */
export const IN_TREATMENT = 'remediating';

export interface RiskSubject {
  kind: 'process' | 'asset';
  /** The uuid of the process, or the `assetId`. */
  id: string;
  /** As it was called when the risk was found. */
  name: string;
}

export interface RiskDraft {
  title: string;
  subject: RiskSubject;
  threats: readonly string[];
  goals: readonly Goal[];
  description: string;
  inPlace: string;
  owner?: Party;
}

/** `rate`: likelihood or impact is missing. `submit`: rated, not yet with the management. `treat`: approved, the measures are still to do. `review`: the approval has ended. */
export type RegisterStep = 'rate' | 'submit' | 'decide' | 'treat' | 'approved' | 'review' | 'closed';

export interface RiskApproval {
  by: string;
  until: string;
  note: string;
  href: string;
}

export interface RegisterRisk {
  /** The key of the item. */
  key: string;
  /** `R-001` */
  number: string;
  title: string;
  subject?: RiskSubject;
  facts: RiskFacts;
  step: RegisterStep;
  /** `YYYY-MM-DD`, '' when none. */
  due: string;
  /** The day on which the risk owner authorized the measures. */
  authorized?: string;
  approval?: RiskApproval;
  returned?: { by: string; reason: string };
  /** Of its subject when it was submitted; absent for one from before v0.70.0. */
  need?: NeedByGoal;
  /** Who submitted it approved it as well. */
  samePerson: boolean;
}


function subjectOf(item: PoamItem): RiskSubject | undefined {
  const prop = item.props?.find((p) => isTalosProp(p, TALOS_PROP.riskSubject));
  return prop && (prop.class === 'process' || prop.class === 'asset') ? { kind: prop.class, id: prop.value, name: prop.remarks ?? prop.value } : undefined;
}

export const approvalFrom = (poam: PlanOfActionAndMilestones, entry: RiskLogEntry): RiskApproval => ({
  by: loggedBy(poam, entry),
  until: dayOf(entry.end),
  note: entry.description ?? '',
  href: entry.links?.[0]?.href ?? '',
});

/** What was asked last, and what the management said to it. */
function lastRound(risk: Risk) {
  const entries = currentEntries(risk);
  const asked = lastIndexWhere(entries, (e) => e.statusChange === REQUESTED);
  const decided = lastIndexWhere(entries, (e) => decisionOf(e) !== undefined);
  return { asked: entries[asked], decision: decided > asked ? entries[decided] : undefined };
}

type State = Pick<RegisterRisk, 'step' | 'approval' | 'returned' | 'samePerson'>;
function stateOf(poam: PlanOfActionAndMilestones, risk: Risk, rated: boolean, today: string): State {
  const { asked, decision } = lastRound(risk);
  if (risk.status === CLOSED) return { step: 'closed', samePerson: false };
  if (risk.status === REQUESTED) return { step: 'decide', samePerson: false };
  if (decisionOf(decision) === 'approved' && (risk.status === ACCEPTED || risk.status === IN_TREATMENT)) {
    const approval = approvalFrom(poam, decision!);
    const [by, from] = [decision, asked].map((e) => e?.loggedBy?.[0]?.partyUuid);
    return { step: approval.until < today ? 'review' : risk.status === ACCEPTED ? 'approved' : 'treat', approval, samePerson: by !== undefined && by === from };
  }
  const returned = decisionOf(decision) === 'returned' ? { returned: { by: loggedBy(poam, decision), reason: decision!.description ?? '' } } : {};
  return { step: rated ? 'submit' : 'rate', samePerson: false, ...returned };
}

/** In the order of the document. */
export function registerRisks(poam: PlanOfActionAndMilestones, today: string): RegisterRisk[] {
  const risks = new Map((poam.risks ?? []).map((r) => [r.uuid, r]));
  return poam.poamItems.flatMap((item, i): RegisterRisk[] => {
    const number = riskNumberOf(item);
    const risk = risks.get(item.relatedRisks?.[0]?.riskUuid ?? '');
    if (!number || !risk) return [];
    const facts = riskFacts(poam, risk);
    const subject = subjectOf(item);
    const { asked } = lastRound(risk);
    const need = needAtSubmission(asked);
    return [
      {
        key: poamItemKey(item, i),
        number,
        title: item.title,
        ...(subject ? { subject } : {}),
        facts,
        due: dayOf(risk.deadline),
        ...(getTalosProp(asked?.props, TALOS_PROP.planAuthorized) ? { authorized: dayOf(asked!.start) } : {}),
        ...(need ? { need } : {}),
        ...stateOf(poam, risk, facts.rating !== undefined, today),
      },
    ];
  });
}

/** Approvals that have ended while the measures are still to do; an accepted risk that has ended is overdue by itself. */
export const endedApprovals = (poam: PlanOfActionAndMilestones, today: string): { key: string; until: string }[] =>
  registerRisks(poam, today).flatMap((r) => (r.step === 'review' && riskOfKey(poam, r.key)?.status === IN_TREATMENT ? [{ key: r.key, until: r.approval!.until }] : []));

export interface NeedDifference {
  goal: Goal;
  before: Need | undefined;
  now: Need | undefined;
}

/** While somebody rates it they see the need as it is; before that and once it is closed nothing has to be looked at again. */
const RATED_BEFORE: ReadonlySet<RegisterStep> = new Set(['decide', 'treat', 'approved', 'review']);
/** What has changed at its process or asset since it was submitted (annex 3, 35). `now`: undefined when that is gone. */
export const changedNeed = ({ need, step }: Pick<RegisterRisk, 'need' | 'step'>, now: NeedByGoal | undefined): NeedDifference[] =>
  need && now && RATED_BEFORE.has(step) ? GOALS.filter((g) => need[g] !== now[g]).map((goal) => ({ goal, before: need[goal], now: now[goal] })) : [];

export const riskNumber = (n: number): string => `R-${String(n).padStart(3, '0')}`;
/** 0 when there is none. */
export const highestNumber = (poams: readonly PlanOfActionAndMilestones[]): number =>
  poams.flatMap((p) => p.poamItems).reduce((max, item) => Math.max(max, Number(/^R-(\d+)$/.exec(riskNumberOf(item) ?? '')?.[1] ?? 0)), 0);

/** The owner of the risk also answers for its measures. Changes `poam` and `risk`. */
function setOwner(poam: PlanOfActionAndMilestones, risk: Risk, owner: Party | undefined): void {
  const response = (risk.remediations ??= [plannedRemediation(risk.title)])[0]!;
  const task = (response.tasks ??= plannedRemediation(risk.title).tasks!)[0]!;
  const others = (task.responsibleRoles ?? []).filter((r) => r.roleId !== RISK_OWNER);
  let own: typeof others = [];
  if (owner?.name?.trim()) {
    const [{ partyUuid, roleId }] = signedBy(poam, owner, RISK_OWNER) as [ReturnType<typeof signedBy>[number]];
    const party = poam.metadata.parties!.find((p) => p.uuid === partyUuid)!;
    own = changeResponsible({ metadata: poam.metadata, list: undefined }, { id: roleId, title: roleId }, [party], 'roles').list;
  }
  const list = [...own, ...others];
  if (list.length > 0) task.responsibleRoles = list;
  else delete task.responsibleRoles;
}

/** A copy with a risk for each draft, numbered on from `highest`. */
export function addRisks(poam: PlanOfActionAndMilestones, drafts: readonly RiskDraft[], highest: number): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  drafts.forEach(({ title, subject, threats, goals, description, inPlace, owner }, i) => {
    const about: Prop = { name: TALOS_PROP.riskSubject, ns: TALOS_NS, class: subject.kind, value: subject.id, remarks: subject.name };
    const props = [...withTalosProp(undefined, TALOS_PROP.riskNumber, riskNumber(highest + 1 + i)), about];
    const risk: Risk = { uuid: globalThis.crypto.randomUUID(), title, description, statement: description, props: structuredClone(props), status: 'open', remediations: [plannedRemediation(title)] };
    writeAnalysis(next, risk, { by: owner ?? { uuid: '', type: 'person' }, threats, goals, description, inPlace, likelihood: '', impact: '', impactReason: '', treatment: '', measures: '', due: '', residualLikelihood: '', residualImpact: '' });
    setOwner(next, risk, owner);
    next.risks = [...(next.risks ?? []), risk];
    next.poamItems.push({ uuid: globalThis.crypto.randomUUID(), title, description, props, relatedRisks: [{ riskUuid: risk.uuid }] });
  });
  return next;
}

/** Changes `poam`, `risk` and `item`. */
function write(poam: PlanOfActionAndMilestones, risk: Risk, item: PoamItem, input: AnalysisInput, matrix?: RiskMatrix): void {
  writeAnalysis(poam, risk, input, matrix);
  setOwner(poam, risk, input.by);
  if (input.title.trim()) item.title = risk.title = input.title.trim();
  item.description = risk.description = input.description.trim();
  if (isRealDay(input.due) && input.treatment !== 'accept') risk.deadline = endOf(input.due);
  else delete risk.deadline;
}

const stepOf = (poam: PlanOfActionAndMilestones, key: string, today: string) => registerRisks(poam, today).find((r) => r.key === key)?.step;
/** @throws UserError when somebody else has moved it on. */
function expectStep(poam: PlanOfActionAndMilestones, key: string, today: string, ...steps: RegisterStep[]): void {
  const step = stepOf(poam, key, today);
  if (!step || !steps.includes(step)) throw new UserError('risk-moved-on', {}, `The risk is at "${step ?? 'none'}".`);
}

/** Half filled is fine. @throws UserError once it was submitted, or for a rating without an owner. */
export function saveRisk(poam: PlanOfActionAndMilestones, key: string, input: AnalysisInput, matrix?: RiskMatrix): PlanOfActionAndMilestones {
  expectStep(poam, key, '', 'rate', 'submit');
  return changeRisks(poam, [key], (risk, next, _key, item) => write(next, risk, item, input, matrix));
}

/** The risk owner authorizes the measures and hands it to the management; also again, for a review. @throws UserError when something is missing. */
export function submitRisk(poam: PlanOfActionAndMilestones, key: string, input: AnalysisInput, { day, matrix, need }: Submission): PlanOfActionAndMilestones {
  if (missingInAnalysis(input, { needsDue: true }).length > 0) throw new UserError('risk-analysis-incomplete', {}, 'Something BSI asks for is missing.');
  expectStep(poam, key, day, 'rate', 'submit', 'decide', 'treat', 'approved', 'review');
  return changeRisks(poam, [key], (risk, next, _key, item) => {
    write(next, risk, item, input, matrix);
    if (input.treatment !== 'accept') risk.remediations![0]!.lifecycle = 'planned';
    setRiskStatus(risk, REQUESTED, submission(next, input, day, need));
  });
}

export interface RiskApprovalInput {
  by: Party;
  until: string;
  /** Required for an exception. */
  note: string;
  /** Where the signed decision is. */
  href: string;
  day: string;
  /** The highest level that meets the acceptance criteria; absent without a method. */
  acceptable?: RiskLevel;
}

/** @throws UserError without a person or a later day, or for an exception without a reason. */
export function approveRisk(poam: PlanOfActionAndMilestones, key: string, { by, until, note, href, day, acceptable }: RiskApprovalInput): PlanOfActionAndMilestones {
  if (!by.name?.trim() || !isRealDay(until) || until <= day) throw new UserError('risk-approval-incomplete', {}, 'The person or a later day is missing.');
  expectStep(poam, key, day, 'decide');
  return changeRisks(poam, [key], (risk, next) => {
    const facts = riskFacts(next, risk);
    const exception = isException(facts, acceptable);
    if (exception && !note.trim()) throw new UserError('risk-exception-reason', {}, 'An exception needs a reason.');
    setRiskStatus(risk, facts.treatment === 'accept' ? ACCEPTED : IN_TREATMENT, {
      title: exception ? 'Exception approved by the management' : 'Approved by the management',
      ...(note.trim() ? { description: note.trim() } : {}),
      ...(href.trim() ? { links: [{ href: href.trim(), rel: 'evidence' }] } : {}),
      start: startOf(day),
      end: endOf(until),
      loggedBy: signedBy(next, by, MANAGEMENT),
      props: withTalosProp(undefined, TALOS_PROP.managementDecision, 'approved'),
    });
  });
}

/** @throws UserError without a person or a reason. */
export function returnRisk(poam: PlanOfActionAndMilestones, key: string, { by, reason, day }: { by: Party; reason: string; day: string }): PlanOfActionAndMilestones {
  if (!by.name?.trim() || !reason.trim()) throw new UserError('risk-return-incomplete', {}, 'The person or the reason is missing.');
  expectStep(poam, key, day, 'decide');
  return changeRisks(poam, [key], (risk, next) =>
    setRiskStatus(risk, 'open', {
      title: 'Sent back by the management',
      description: reason.trim(),
      start: startOf(day),
      loggedBy: signedBy(next, by, MANAGEMENT),
      props: withTalosProp(undefined, TALOS_PROP.managementDecision, 'returned'),
    }),
  );
}

/** From now on what remains is accepted, as long as the approval holds. @throws UserError without a text or a link. */
export function measuresDone(poam: PlanOfActionAndMilestones, key: string, { proof, href, day }: Proof): PlanOfActionAndMilestones {
  if (!proof.trim() && !href.trim()) throw new UserError('action-no-proof', {}, 'A text or a link is needed as proof.');
  expectStep(poam, key, day, 'treat');
  return changeRisks(poam, [key], (risk) => {
    const { decision } = lastRound(risk);
    setRiskStatus(risk, ACCEPTED, {
      title: 'Measures implemented',
      ...(proof.trim() ? { description: proof.trim() } : {}),
      ...(href.trim() ? { links: [{ href: href.trim(), rel: 'evidence' }] } : {}),
      start: startOf(day),
      end: decision!.end!,
      loggedBy: decision!.loggedBy,
    });
    risk.remediations![0]!.lifecycle = 'completed';
  });
}

/** It does not exist any more, or never did. @throws UserError without a text or a link. */
export const closeRisk = (poam: PlanOfActionAndMilestones, key: string, proof: Proof): PlanOfActionAndMilestones => {
  if (!riskOfKey(poam, key)) throw new UserError('risk-moved-on', {}, 'The risk is gone.');
  return closeItem(poam, key, proof);
};

