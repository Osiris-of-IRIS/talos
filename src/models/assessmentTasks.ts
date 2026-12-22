/**
 * Tasks and terms of an assessment plan (ADR-0068 §3). TALOS edits a task's title, type, description,
 * timing, dependencies and responsible roles; subtasks, linked activities and everything else are kept
 * as they are. Functions return a new plan and never write an empty list or half a timing, so the plan
 * stays schema-valid. Pure. Decision IDs: ADR-0068, ADR-0040.
 */
import type { AssessmentPlan, AssessmentSubject } from './assessmentPlan';
import type { Part } from './control';
import type { ResponsibleRole } from './ssp';

export interface AssessmentTask {
  uuid: string;
  /** `milestone`, `action`, or another token. */
  type: string;
  title: string;
  description?: string;
  timing?: {
    onDate?: { date: string };
    withinDateRange?: { start: string; end: string };
    atFrequency?: { period: number; unit: string };
  };
  dependencies?: { taskUuid: string; remarks?: string }[];
  responsibleRoles?: ResponsibleRole[];
  /** What the task looks at; edited through `assessmentSubjects.ts`. None: everything in the plan. */
  subjects?: AssessmentSubject[];
  tasks?: AssessmentTask[];
  associatedActivities?: unknown[];
}

/** OSCAL `assessment-part`; unlike a control's part it is identified by a uuid. */
export type TermPart = Omit<Part, 'id'> & { uuid?: string };

export const TASK_TYPES = ['action', 'milestone'] as const;
export const FREQUENCY_UNITS = ['days', 'months', 'years', 'hours', 'minutes', 'seconds'] as const;
/** The kinds of terms OSCAL names for an assessment plan. */
export const TERM_NAMES = [
  'rules-of-engagement',
  'disclosures',
  'assessment-inclusions',
  'assessment-exclusions',
  'results-delivery',
  'assumptions',
  'methodology',
] as const;

export type TaskTiming =
  | { kind: 'none' }
  | { kind: 'on-date'; date: string }
  | { kind: 'range'; start: string; end: string }
  | { kind: 'frequency'; period: number; unit: string };

export const newTask = (title: string): AssessmentTask => ({ uuid: globalThis.crypto.randomUUID(), type: 'action', title });
export const newTerm = (name: string): TermPart => ({ uuid: globalThis.crypto.randomUUID(), name });

const day = (instant: string) => instant.slice(0, 10);

export function timingOf(task: AssessmentTask): TaskTiming {
  const { onDate, withinDateRange: range, atFrequency } = task.timing ?? {};
  if (onDate) return { kind: 'on-date', date: day(onDate.date) };
  if (range) return { kind: 'range', start: day(range.start), end: day(range.end) };
  if (atFrequency) return { kind: 'frequency', period: atFrequency.period, unit: atFrequency.unit };
  return { kind: 'none' };
}

function oscalTiming(t: TaskTiming): AssessmentTask['timing'] {
  switch (t.kind) {
    case 'on-date':
      return t.date ? { onDate: { date: `${t.date}T00:00:00Z` } } : undefined;
    case 'range':
      return t.start && t.end && t.start <= t.end
        ? { withinDateRange: { start: `${t.start}T00:00:00Z`, end: `${t.end}T23:59:59Z` } }
        : undefined;
    case 'frequency':
      return Number.isInteger(t.period) && t.period > 0 ? { atFrequency: { period: t.period, unit: t.unit } } : undefined;
    default:
      return undefined;
  }
}

/** The task with this timing; without one while the entry is incomplete or impossible. */
export function withTiming(task: AssessmentTask, timing: TaskTiming): AssessmentTask {
  const next = { ...task };
  delete next.timing;
  const written = oscalTiming(timing);
  if (written) next.timing = written;
  return next;
}

/** `value` without keys that are empty text or empty lists. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)),
  ) as T;
}

/** Adds the task, or replaces the one with its uuid. The title is required, so it is kept when empty. */
export function withTask(plan: AssessmentPlan, task: AssessmentTask): AssessmentPlan {
  const tasks = plan.tasks ?? [];
  const next = { ...compact(task), title: task.title };
  const known = tasks.some((t) => t.uuid === task.uuid);
  return { ...plan, tasks: known ? tasks.map((t) => (t.uuid === task.uuid ? next : t)) : [...tasks, next] };
}

export function withoutTask(plan: AssessmentPlan, uuid: string): AssessmentPlan {
  const { tasks = [], ...rest } = plan;
  const next = tasks
    .filter((t) => t.uuid !== uuid)
    .map((t) => (t.dependencies ? compact({ ...t, dependencies: t.dependencies.filter((d) => d.taskUuid !== uuid) }) : t));
  return next.length > 0 ? { ...rest, tasks: next } : rest;
}

/** The tasks `uuid` may depend on: all but itself and those that already (indirectly) wait for it. */
export function dependencyChoices(tasks: readonly AssessmentTask[], uuid: string): AssessmentTask[] {
  const waiting = new Set([uuid]);
  for (let before = 0; before !== waiting.size; ) {
    before = waiting.size;
    for (const t of tasks) if (t.dependencies?.some((d) => waiting.has(d.taskUuid))) waiting.add(t.uuid);
  }
  return tasks.filter((t) => !waiting.has(t.uuid));
}

/** Replaces the term at `index`, or the one with its uuid, or adds it. */
export function withTerm(plan: AssessmentPlan, term: TermPart, index?: number): AssessmentPlan {
  const parts = plan.termsAndConditions?.parts ?? [];
  const at = index ?? parts.findIndex((p) => p.uuid && p.uuid === term.uuid);
  const next = compact(term);
  return { ...plan, termsAndConditions: { parts: at >= 0 ? parts.map((p, i) => (i === at ? next : p)) : [...parts, next] } };
}

export function withoutTerm(plan: AssessmentPlan, index: number): AssessmentPlan {
  const { termsAndConditions, ...rest } = plan;
  const parts = (termsAndConditions?.parts ?? []).filter((_, i) => i !== index);
  return parts.length > 0 ? { ...rest, termsAndConditions: { parts } } : rest;
}
