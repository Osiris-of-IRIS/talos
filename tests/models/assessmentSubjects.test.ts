/**
 * What a task of an assessment plan looks at (ADR-0068 §3, amended 2026-12-22): components and inventory
 * items of the SSP, all or single ones; the plan's scope grows with a choice; what no longer exists is
 * found; other subject types and exclusions stay. Schema-valid at every step.
 * Decision IDs: ADR-0001, ADR-0068, ADR-0040. Covers TEST-AP-10.
 */
import { describe, expect, it } from 'vitest';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import type { AssessmentPlan, AssessmentSubject } from '@/models/assessmentPlan';
import { keptSubjectCount, subjectChoice, subjectOptions, withTaskSubject, type SubjectType } from '@/models/assessmentSubjects';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';

const id = (n: number) => `99999999-0000-4000-8000-00000000000${n}`;
const [TASK, C1, C2, I1, I2, PARTY] = [id(1), id(2), id(3), id(4), id(5), id(6)] as [string, string, string, string, string, string];

const ssp = {
  systemImplementation: {
    components: [
      { uuid: C1, title: 'Firewall' },
      { uuid: C2, title: 'Switch' },
    ],
    inventoryItems: [
      { uuid: I1, description: 'Domain controller', props: [{ name: 'asset-id', value: 'S001' }] },
      { uuid: I2, description: 'File server' },
    ],
  },
} as unknown as SystemSecurityPlan;

const only = (type: string, ...uuids: string[]): AssessmentSubject => ({
  type,
  includeSubjects: uuids.map((subjectUuid) => ({ subjectUuid, type })),
});

function planWith(subjects?: AssessmentSubject[], scope: AssessmentSubject[] = [{ type: 'component', includeAll: {} }, only('inventory-item', I1)]) {
  return {
    uuid: id(9),
    metadata: { title: 'P', version: '1', oscalVersion: OSCAL_AUTHORING_VERSION, lastModified: '2026-12-22T10:00:00Z' },
    importSsp: { href: 'https://example.org/ssp.json' },
    reviewedControls: { controlSelections: [{ includeControls: [{ controlId: 'K1' }] }] },
    assessmentSubjects: scope,
    tasks: [{ uuid: TASK, type: 'action', title: 'Look', ...(subjects ? { subjects } : {}) }],
  } as AssessmentPlan;
}
const subjectsOf = (p: AssessmentPlan) => p.tasks![0]!.subjects;
const errors = async (p: AssessmentPlan) =>
  (await checkArtifactCompliance('assessmentPlan', p)).issues.filter((i) => i.severity !== 'warning').map((i) => `${i.pointer} ${i.code}`);
const pick = (p: AssessmentPlan, type: SubjectType, change: Parameters<typeof withTaskSubject>[3]) => withTaskSubject(p, TASK, type, change);

describe('subjectOptions', () => {
  it('names components by title and inventory items by description and asset id', () => {
    expect(subjectOptions(ssp, planWith())).toEqual({
      component: [
        { uuid: C1, name: 'Firewall' },
        { uuid: C2, name: 'Switch' },
      ],
      'inventory-item': [
        { uuid: I1, name: 'Domain controller (S001)' },
        { uuid: I2, name: 'File server' },
      ],
    });
  });

  it("includes the plan's own local definitions", () => {
    const plan = { ...planWith(), localDefinitions: { components: [{ uuid: PARTY, title: 'Scanner' }] } };
    expect(subjectOptions(ssp, plan).component.map((o) => o.name)).toContain('Scanner');
  });
});

describe('withTaskSubject', () => {
  it('adds and removes single subjects; the last one leaves no empty list', async () => {
    let p = pick(planWith(), 'component', { uuid: C1, on: true });
    p = pick(p, 'component', { uuid: C2, on: true });
    expect(subjectsOf(p)).toEqual([only('component', C1, C2)]);
    expect(subjectChoice(p.tasks![0]!.subjects, 'component')).toEqual({ all: false, uuids: [C1, C2] });
    expect(await errors(p)).toEqual([]);
    p = pick(p, 'component', { uuid: C1, on: false });
    p = pick(p, 'component', { uuid: C2, on: false });
    expect(p.tasks![0]).not.toHaveProperty('subjects');
    expect(await errors(p)).toEqual([]);
  });

  it('choosing the same subject twice adds it once', () => {
    const p = pick(planWith([only('component', C1)]), 'component', { uuid: C1, on: true });
    expect(subjectsOf(p)).toEqual([only('component', C1)]);
  });

  it('"all" replaces the single ones of that type only, and can be taken back', async () => {
    let p = pick(planWith([only('component', C1), only('inventory-item', I1)]), 'component', { all: true });
    expect(subjectsOf(p)).toEqual([{ type: 'component', includeAll: {} }, only('inventory-item', I1)]);
    expect(subjectChoice(subjectsOf(p), 'component')).toEqual({ all: true, uuids: [] });
    expect(await errors(p)).toEqual([]);
    p = pick(p, 'component', { all: false });
    expect(subjectsOf(p)).toEqual([only('inventory-item', I1)]);
  });

  it('keeps other subject types, exclusions and what a subject carries', async () => {
    const party = only('party', PARTY);
    const excluding: AssessmentSubject = {
      type: 'component',
      description: 'Network gear',
      includeSubjects: [{ subjectUuid: C1, type: 'component', remarks: 'first' }],
      excludeSubjects: [{ subjectUuid: C2, type: 'component' }],
    };
    const plan = planWith([party, excluding]);
    expect(keptSubjectCount(subjectsOf(plan))).toBe(2); // the party and the exclusion
    const p = pick(plan, 'component', { uuid: PARTY, on: true });
    expect(subjectsOf(p)).toEqual([
      party,
      { ...excluding, includeSubjects: [...excluding.includeSubjects!, { subjectUuid: PARTY, type: 'component' }] },
    ]);
    expect(await errors(p)).toEqual([]);
  });
});

it('choosing a subject the task excludes takes the exclusion back', () => {
  const out: AssessmentSubject = { ...only('component', C1), excludeSubjects: [{ subjectUuid: C2, type: 'component' }] };
  expect(subjectsOf(pick(planWith([out]), 'component', { uuid: C2, on: true }))).toEqual([only('component', C1, C2)]);
});

describe("the plan's scope", () => {
  it('grows with a subject outside it, and stays as it is for one inside', async () => {
    const inside = pick(planWith(), 'inventory-item', { uuid: I1, on: true });
    expect(inside.assessmentSubjects).toEqual(planWith().assessmentSubjects);
    const outside = pick(planWith(), 'inventory-item', { uuid: I2, on: true });
    expect(outside.assessmentSubjects).toEqual([{ type: 'component', includeAll: {} }, only('inventory-item', I1, I2)]);
    expect(await errors(outside)).toEqual([]);
  });

  it('takes back an exclusion of the chosen subject', async () => {
    const scope: AssessmentSubject[] = [{ type: 'component', includeAll: {}, excludeSubjects: [{ subjectUuid: C1, type: 'component' }] }];
    const p = pick(planWith(undefined, scope), 'component', { uuid: C1, on: true });
    expect(p.assessmentSubjects).toEqual([{ type: 'component', includeAll: {} }]);
    expect(await errors(p)).toEqual([]);
  });

  it('"all" of a type puts the whole type in scope', async () => {
    const p = pick(planWith(), 'inventory-item', { all: true });
    expect(p.assessmentSubjects).toEqual([
      { type: 'component', includeAll: {} },
      { type: 'inventory-item', includeAll: {} },
    ]);
    expect(await errors(p)).toEqual([]);
  });

  it('never shrinks when a subject is removed from a task', () => {
    const p = pick(planWith([only('inventory-item', I1)]), 'inventory-item', { uuid: I1, on: false });
    expect(p.assessmentSubjects).toEqual(planWith().assessmentSubjects);
  });
});
