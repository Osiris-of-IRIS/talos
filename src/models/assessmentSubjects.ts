/**
 * What the tasks of an assessment plan look at (ADR-0068 §3): the components and inventory items of its
 * SSP, all of a type or single ones. OSCAL treats a subject the plan does not name as out of scope, so
 * choosing one for a task adds it to the plan's own subjects; taking it back never shrinks them. Other
 * subject types, exclusions and whatever an entry carries are kept. Pure. Decision IDs: ADR-0068, ADR-0040.
 */
import type { AssessmentPlan, AssessmentSubject } from './assessmentPlan';
import type { Prop } from './oscalBase';
import type { SystemSecurityPlan } from './ssp';

export const SUBJECT_TYPES = ['component', 'inventory-item'] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export interface SubjectOption {
  uuid: string;
  name: string;
}
export type SubjectOptions = Record<SubjectType, SubjectOption[]>;

/** Take a single subject, or all of the type, on or off. */
export type SubjectChange = { uuid: string; on: boolean } | { all: boolean };

const isEdited = (type: string): type is SubjectType =>
  (SUBJECT_TYPES as readonly string[]).includes(type);

interface Named {
  uuid: string;
  title?: string;
  description?: string;
  props?: Prop[];
}

function optionOf(item: Named): SubjectOption {
  const assetId = item.props?.find((p) => p.name === 'asset-id')?.value;
  const name = item.title || item.description || item.uuid;
  return { uuid: item.uuid, name: assetId ? `${name} (${assetId})` : name };
}

/** What a task can look at: the SSP's components and inventory items, and those the plan defines itself. */
export function subjectOptions(
  ssp: SystemSecurityPlan,
  plan: Pick<AssessmentPlan, 'localDefinitions'>,
): SubjectOptions {
  const system = ssp.systemImplementation;
  const local = plan.localDefinitions;
  return {
    component: [...(system?.components ?? []), ...((local?.components ?? []) as Named[])].map(
      optionOf,
    ),
    'inventory-item': [
      ...(system?.inventoryItems ?? []),
      ...((local?.inventoryItems ?? []) as Named[]),
    ].map(optionOf),
  };
}

/** The subjects of one type a list names. */
export function subjectChoice(
  subjects: readonly AssessmentSubject[] | undefined,
  type: SubjectType,
): { all: boolean; uuids: string[] } {
  const entries = (subjects ?? []).filter((s) => s.type === type);
  return {
    all: entries.some((s) => s.includeAll),
    uuids: [
      ...new Set(entries.flatMap((s) => (s.includeSubjects ?? []).map((x) => x.subjectUuid))),
    ],
  };
}

/** How many entries hold something TALOS does not edit: another type, or exclusions. */
export const keptSubjectCount = (subjects: readonly AssessmentSubject[] | undefined): number =>
  (subjects ?? []).filter((s) => !isEdited(s.type) || s.excludeSubjects?.length).length;

/** `subjects` without the exclusion of `uuid`, or without any exclusion, in the entries of `type`. */
function withoutExclusions(
  subjects: readonly AssessmentSubject[],
  type: SubjectType,
  uuid?: string,
): AssessmentSubject[] {
  return subjects.map((s) => {
    if (s.type !== type || !s.excludeSubjects) return s;
    const { excludeSubjects, ...rest } = s;
    const left = uuid ? excludeSubjects.filter((x) => x.subjectUuid !== uuid) : [];
    return left.length > 0 ? { ...rest, excludeSubjects: left } : rest;
  });
}

function withSubject(
  subjects: readonly AssessmentSubject[],
  type: SubjectType,
  uuid: string,
): AssessmentSubject[] {
  const open = withoutExclusions(subjects, type, uuid);
  const { all, uuids } = subjectChoice(open, type);
  if (all || uuids.includes(uuid)) return open;
  const added = { subjectUuid: uuid, type };
  const at = open.findIndex((s) => s.type === type && s.includeSubjects);
  if (at < 0) return [...open, { type, includeSubjects: [added] }];
  return open.map((s, i) =>
    i === at ? { ...s, includeSubjects: [...s.includeSubjects!, added] } : s,
  );
}

/** An entry that would include nothing is dropped: OSCAL does not allow one. */
function withoutSubject(
  subjects: readonly AssessmentSubject[],
  type: SubjectType,
  uuid: string,
): AssessmentSubject[] {
  return subjects.flatMap((s) => {
    if (s.type !== type || !s.includeSubjects) return [s];
    const left = s.includeSubjects.filter((x) => x.subjectUuid !== uuid);
    return left.length > 0 ? [{ ...s, includeSubjects: left }] : [];
  });
}

/** One entry for all of the type, in place of those that name single ones. */
function withAll(subjects: readonly AssessmentSubject[], type: SubjectType): AssessmentSubject[] {
  const at = subjects.findIndex((s) => s.type === type);
  if (at < 0) return [...subjects, { type, includeAll: {} }];
  return subjects.flatMap((s, i) => {
    if (s.type !== type) return [s];
    if (i !== at) return [];
    const all: AssessmentSubject = { ...s, includeAll: {} };
    delete all.includeSubjects;
    return [all];
  });
}

function changed(
  subjects: readonly AssessmentSubject[],
  type: SubjectType,
  change: SubjectChange,
): AssessmentSubject[] {
  if ('all' in change)
    return change.all
      ? withAll(subjects, type)
      : subjects.filter((s) => s.type !== type || !s.includeAll);
  return change.on
    ? withSubject(subjects, type, change.uuid)
    : withoutSubject(subjects, type, change.uuid);
}

/** The plan's subjects, grown so that they cover what was just chosen. */
function grownScope(
  scope: readonly AssessmentSubject[],
  type: SubjectType,
  change: SubjectChange,
): AssessmentSubject[] {
  const next = changed(scope, type, change);
  return 'all' in change ? withoutExclusions(next, type) : next;
}

/** The plan with one change to what a task looks at. */
export function withTaskSubject(
  plan: AssessmentPlan,
  taskUuid: string,
  type: SubjectType,
  change: SubjectChange,
): AssessmentPlan {
  const tasks = (plan.tasks ?? []).map((task) => {
    if (task.uuid !== taskUuid) return task;
    const { subjects = [], ...rest } = task;
    const next = changed(subjects, type, change);
    return next.length > 0 ? { ...rest, subjects: next } : rest;
  });
  const takesOn = 'all' in change ? change.all : change.on;
  return {
    ...plan,
    tasks,
    ...(takesOn
      ? { assessmentSubjects: grownScope(plan.assessmentSubjects ?? [], type, change) }
      : {}),
  };
}
