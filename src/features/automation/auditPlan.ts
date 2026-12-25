// An assessment plan as a program works through it (ADR-0104): per control what to determine and how, what the SSP claims, and what is
// still open; for the whole, the rules and what is in scope. Pure. Decision IDs: ADR-0104, ADR-0092, ADR-0068.
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resultRowsOf } from '@/data/assessmentResultsGeneration';
import type { StoredArtifact } from '@/data/db';
import { isMethod, leafObjectives, methodsOf } from '@/models/assessmentObjectives';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { subjectChoice, subjectOptions, SUBJECT_TYPES, type SubjectType } from '@/models/assessmentSubjects';
import type { Part } from '@/models/control';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Proposal } from './store';

export interface PlannedControl {
  id: string;
  objectives: { id: string; text: string }[];
  methods: { method: string; how?: string }[];
  /** Only an interview is planned: a program cannot do that alone. */
  forPeople: boolean;
  /** The last outcome recorded for this plan. */
  result?: { state: string; date: string };
  /** Waits for the user's decision. */
  proposed: boolean;
}

const methodNames = (part: Part) => methodsOf([part]);

/** `results`: those of this plan, in the order they were made. */
export function plannedControls(plan: StoredArtifact<AssessmentPlan>, results: readonly StoredArtifact<AssessmentResults>[], proposals: readonly Proposal[]): PlannedControl[] {
  const recorded = new Map<string, { state: string; date: string }>();
  for (const { artifact } of results)
    for (const { controlId, state, notChecked, date } of resultRowsOf(artifact)) {
      if (state === 'not-assessed' && notChecked === undefined) continue;
      if ((recorded.get(controlId)?.date ?? '') <= date) recorded.set(controlId, { state: notChecked === undefined ? state : 'not-checked', date });
    }
  const proposed = new Set(proposals.flatMap((p) => (p.kind === 'result' && p.state === 'open' && p.document.uuid === plan.uuid ? [p.control.id] : [])));
  return assessmentRowsOf(plan.artifact).map(({ controlId, methods, parts }) => {
    const result = recorded.get(controlId);
    return {
      id: controlId,
      objectives: leafObjectives(parts),
      methods: parts.filter(isMethod).flatMap((part) => methodNames(part).map((method) => ({ method, ...(part.prose ? { how: part.prose } : {}) }))),
      forPeople: methods.length > 0 && methods.every((m) => m === 'INTERVIEW'),
      ...(result ? { result } : {}),
      proposed: proposed.has(controlId),
    };
  });
}

export const isOpen = (control: PlannedControl): boolean => !control.result && !control.proposed;

/** What the plan names; a plan that names nothing of a type leaves it out of scope, as in OSCAL. */
export function scopeOf(plan: AssessmentPlan, ssp: SystemSecurityPlan | undefined): { components: string[]; assets: string[] } {
  const excluded = new Set((plan.assessmentSubjects ?? []).flatMap((s) => s.excludeSubjects ?? []).map((s) => s.subjectUuid));
  const options = ssp && subjectOptions(ssp, plan);
  const names = (type: SubjectType) => {
    const { all, uuids } = subjectChoice(plan.assessmentSubjects, type);
    return (options?.[type] ?? []).filter((o) => (all || uuids.includes(o.uuid)) && !excluded.has(o.uuid)).map((o) => o.name);
  };
  const [components, assets] = SUBJECT_TYPES.map(names) as [string[], string[]];
  return { components, assets };
}

/** The terms of the plan, such as the rules of engagement. */
export function rulesOf(plan: AssessmentPlan): { kind: string; title?: string; text: string }[] {
  return (plan.termsAndConditions?.parts ?? []).flatMap(({ name, title, prose }) => (prose?.trim() ? [{ kind: name, ...(title ? { title } : {}), text: prose }] : []));
}
