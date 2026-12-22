/**
 * What the plan editor adds to a plan (ADR-0068 §3): controls of the SSP put back with their
 * information by precedence; tasks with timing, dependencies (never circular) and roles; terms and
 * conditions. Schema-valid at every step; what TALOS does not edit (subtasks, activities) stays.
 * Decision IDs: ADR-0001, ADR-0068, ADR-0057, ADR-0040. Covers TEST-AP-08.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import { addableControls, assessmentRowsOf, withAddedControls, withRowParts, withoutRow } from '@/data/assessmentPlanGeneration';
import {
  TERM_NAMES,
  dependencyChoices,
  newTask,
  newTerm,
  timingOf,
  withTask,
  withTerm,
  withTiming,
  withoutTask,
  withoutTerm,
} from '@/models/assessmentTasks';
import type { Catalog } from '@/models/catalog';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { seed, storedPlan } from '../features/assessmentFixtures';

let plan: AssessmentPlan;
let ssp: Awaited<ReturnType<typeof seed>>['good'];
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  ssp = (await seed()).good;
  plan = (await storedPlan('Run', ssp.uuid)).artifact;
});
const problems = async (p: AssessmentPlan) =>
  (await checkArtifactCompliance('assessmentPlan', p)).issues.filter((i) => i.severity !== 'warning').map((i) => i.pointer);

describe('controls', () => {
  it('offers only controls of the SSP that are still required and not in the plan', async () => {
    const index = await loadWorkspaceIndex();
    expect([...addableControls(plan, ssp, index).keys()]).toEqual([]);
    const less = withoutRow(plan, 'K1');
    expect([...addableControls(less, ssp, index).keys()]).toEqual(['K1']);
    const deselected = structuredClone(ssp);
    deselected.controlImplementation.implementedRequirements.push({ uuid: crypto.randomUUID(), controlId: 'GONE' });
    expect([...addableControls(less, deselected, index).keys()]).toEqual(['K1']);
  });

  it('does not offer a control its catalog has withdrawn', async () => {
    const catalogs = ArtifactRepository.forType<Catalog>('catalog');
    const catalog = structuredClone((await catalogs.getAll())[0]!.artifact);
    catalog.controls![0]!.props!.push({ name: 'status', value: 'withdrawn' });
    await catalogs.update(catalog.uuid, catalog);
    expect(addableControls(withoutRow(plan, 'K1'), ssp, await loadWorkspaceIndex()).size).toBe(0);
  });

  it('puts a control back with its information by precedence; an edit before the removal is not kept', async () => {
    const index = await loadWorkspaceIndex();
    const less = withoutRow(withRowParts(plan, 'K1', []), 'K1');
    const back = withAddedControls(less, ['K1', 'K2', 'NOPE'], ssp, index); // K2 is there, NOPE unknown
    const rows = assessmentRowsOf(back);
    expect(rows.map((r) => [r.controlId, r.source])).toEqual([['K2', 'generated'], ['K1', 'generated']]);
    expect(rows[1]!.objective).toBe('K1 MUSS aktivieren.');
    expect(await problems(back)).toEqual([]);
    expect(assessmentRowsOf(less)).toHaveLength(1); // input unchanged
  });

  it('a plan that reviews all controls needs none added', async () => {
    const all = { ...plan, reviewedControls: { controlSelections: [{ includeAll: {} }] } };
    expect(addableControls(all, ssp, await loadWorkspaceIndex()).size).toBe(0);
  });
});

describe('tasks', () => {
  it('every kind of timing is valid OSCAL and read back as entered', async () => {
    const timings = [
      { kind: 'none' },
      { kind: 'on-date', date: '2027-02-01' },
      { kind: 'range', start: '2027-02-01', end: '2027-02-28' },
      { kind: 'frequency', period: 6, unit: 'months' },
    ] as const;
    let p = plan;
    for (const timing of timings) p = withTask(p, withTiming({ ...newTask('Interview'), description: 'Talk' }, timing));
    expect(p.tasks!.map(timingOf)).toEqual(timings);
    expect(p.tasks![2]!.timing).toEqual({ withinDateRange: { start: '2027-02-01T00:00:00Z', end: '2027-02-28T23:59:59Z' } });
    expect(await problems(p)).toEqual([]);
  });

  it('a timing is written only once it is complete and possible', () => {
    const t = newTask('T');
    expect(withTiming(t, { kind: 'on-date', date: '' }).timing).toBeUndefined();
    expect(withTiming(t, { kind: 'range', start: '2027-03-01', end: '2027-02-01' }).timing).toBeUndefined();
    expect(withTiming(t, { kind: 'frequency', period: 0, unit: 'days' }).timing).toBeUndefined();
  });

  it('changes one task and keeps what TALOS does not edit', () => {
    const task = { ...newTask('A'), tasks: [newTask('Sub')], associatedActivities: [{ activityUuid: 'x' }] };
    const p = withTask(withTask(plan, task), { ...task, title: 'B', description: '' });
    expect(p.tasks).toHaveLength(1);
    expect(p.tasks![0]).toMatchObject({ title: 'B', tasks: task.tasks, associatedActivities: task.associatedActivities });
    expect(p.tasks![0]).not.toHaveProperty('description');
  });

  it('dependencies cannot form a circle; a removed task leaves none behind', () => {
    const [a, b, c] = ['A', 'B', 'C'].map(newTask) as [ReturnType<typeof newTask>, ReturnType<typeof newTask>, ReturnType<typeof newTask>];
    let p = [a, b, c].reduce(withTask, plan);
    p = withTask(p, { ...b, dependencies: [{ taskUuid: a.uuid }] });
    p = withTask(p, { ...c, dependencies: [{ taskUuid: b.uuid }] });
    const choices = (uuid: string) => dependencyChoices(p.tasks!, uuid).map((t) => t.title);
    expect([choices(a.uuid), choices(b.uuid), choices(c.uuid)]).toEqual([[], ['A'], ['A', 'B']]);
    const without = withoutTask(p, b.uuid);
    expect(without.tasks!.map((t) => [t.title, t.dependencies])).toEqual([['A', undefined], ['C', undefined]]);
    expect(withoutTask(withTask(plan, a), a.uuid)).not.toHaveProperty('tasks');
  });

  it('roles are valid OSCAL', async () => {
    expect(await problems(withTask(plan, { ...newTask('A'), responsibleRoles: [{ roleId: 'creator' }] }))).toEqual([]);
  });
});

describe('terms and conditions', () => {
  it('adds, changes and removes a term; every named kind is valid', async () => {
    let p = plan;
    for (const name of TERM_NAMES) p = withTerm(p, { ...newTerm(name), title: 'T', prose: 'Only during office hours.' });
    expect(p.termsAndConditions!.parts).toHaveLength(TERM_NAMES.length);
    expect(await problems(p)).toEqual([]);
    const first = p.termsAndConditions!.parts![0]!;
    p = withTerm(p, { ...first, prose: 'Any time.', title: '' });
    expect(p.termsAndConditions!.parts![0]).toEqual({ uuid: first.uuid, name: first.name, prose: 'Any time.' });
    const single = withTerm(plan, first);
    expect(withoutTerm(single, 0)).not.toHaveProperty('termsAndConditions');
  });
});
