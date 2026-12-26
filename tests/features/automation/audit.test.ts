/**
 * An AI client works through an assessment plan (ADR-0104): it reads what to check, in which system, by which rules and what is still
 * open; it reports per objective, or why something could not be checked; several calls become one assessment. It sees only what is shared.
 * Decision IDs: ADR-0001, ADR-0104, ADR-0092. Covers TEST-AUDIT-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resultRowsOf } from '@/data/assessmentResultsGeneration';
import { useAssetsStore } from '@/features/assets/store';
import { accept } from '@/features/automation/accept';
import { runOperation } from '@/features/automation/operations';
import { refreshAutomation, reject, useAutomation, type Sharing } from '@/features/automation/store';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { SystemSecurityPlan } from '@/models/ssp';

const plans = () => ArtifactRepository.forType<AssessmentPlan>('assessmentPlan');
const results = () => ArtifactRepository.forType<AssessmentResults>('assessmentResults');
const thePlan = async () => (await plans().getAll()).find((p) => p.artifact.metadata.title.includes('Domänen-Controller'))!;
const ALL: Sharing = { all: true, ssps: [] };
let sharing = ALL;
let source = 'claude-code 2.1';
const proposals = () => useAutomation.getState().proposals;
const run = <T>(name: string, args: unknown) => runOperation(name, args, source, sharing) as Promise<T>;

interface Read {
  plan: { uuid: string; title: string };
  ssp: { uuid: string; title: string } | null;
  rules: { kind: string; text: string }[];
  inScope: { components: string[]; assets: string[] };
  total: number;
  open: number;
  more: boolean;
  controls: { id: string; objectives: { id: string; text: string }[]; methods: { method: string }[]; forPeople: boolean; status: string; descriptions: unknown[]; result?: { state: string; date: string }; proposed: boolean }[];
}
const read = (args: object = {}) => run<Read>('get_assessment_plan', { plan: 'S001', ...args });
const propose = (list: object[], more: object = {}) =>
  run<{ proposed: number; unknown: string[]; assessment: string }>('propose_results', { plan: 'S001', tool: 'Claude', results: list, ...more });
const result = (control: string, more: object = {}) => ({ control, state: 'satisfied', evidence: 'seen', date: '2026-12-10', ...more });

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  sharing = ALL;
  source = 'claude-code 2.1';
  await refreshAutomation();
  await useAssetsStore.getState().loadExample('merge');
});

/** The plan with two objectives for its first control, an interview for the second, and a rule. */
async function detailed(): Promise<[string, string]> {
  const record = await thePlan();
  const next = structuredClone(record.artifact);
  const [a, b] = assessmentRowsOf(next).map((r) => r.controlId) as [string, string];
  const list = next.localDefinitions!.objectivesAndMethods!;
  list.find((o) => o.controlId === a)!.parts = [
    { id: 'o1', name: 'assessment-objective', prose: 'First' },
    { id: 'o2', name: 'assessment-objective', prose: 'Second' },
    { id: 'm1', name: 'assessment-method', prose: 'Look at the group policy', props: [{ name: 'method', value: 'EXAMINE', ns: 'http://csrc.nist.gov/ns/rmf' }] },
  ];
  list.find((o) => o.controlId === b)!.parts = [{ id: 'o3', name: 'assessment-objective', prose: 'Third' }, { id: 'm2', name: 'assessment-method', props: [{ name: 'method', value: 'INTERVIEW', ns: 'http://csrc.nist.gov/ns/rmf' }] }];
  next.termsAndConditions = { parts: [{ uuid: crypto.randomUUID(), name: 'rules-of-engagement', prose: 'Only outside business hours.' }] };
  await plans().update(record.uuid, next);
  return [a, b];
}

describe('reading a plan (TEST-AUDIT-02)', () => {
  it('says what is required with the values of the parameters, not with their ids', async () => {
    const [a] = await detailed();
    const metadata = { title: 'Catalog', version: '1', oscalVersion: '1.2.3', lastModified: '2026-01-01T00:00:00Z' };
    const control = { id: a, title: 'Maintenance', params: [{ id: 'p1', values: ['monthly'] }], parts: [{ name: 'statement', prose: 'Maintain {{ insert: param, p1 }}.' }] };
    await ArtifactRepository.forType('catalog').create({ uuid: crypto.randomUUID(), type: 'catalog', origin: 'library', artifact: { uuid: crypto.randomUUID(), metadata, controls: [control] } });
    expect((await read()).controls.find((c) => c.id === a)).toMatchObject({ requires: 'Maintain monthly.' });
  });

  it('says what to check, how, where, by which rules, and what the SSP claims', async () => {
    const [a, b] = await detailed();
    const plan = await read();
    expect(plan.plan.uuid).toBe((await thePlan()).uuid);
    expect(plan.ssp!.title).toBe('Domänen-Controller');
    expect(plan.rules).toEqual([{ kind: 'rules-of-engagement', text: 'Only outside business hours.' }]);
    expect(plan.inScope.assets.join()).toContain('S001');
    expect(plan.inScope.components.length).toBeGreaterThan(0);
    const [first, second] = [a, b].map((id) => plan.controls.find((c) => c.id === id)!);
    expect(first).toMatchObject({ objectives: [{ id: 'o1', text: 'First' }, { id: 'o2', text: 'Second' }], methods: [{ method: 'EXAMINE', how: 'Look at the group policy' }], forPeople: false });
    expect(first!.descriptions.length).toBeGreaterThan(0);
    expect(second!.forPeople).toBe(true);
  });

  it('only what is open: without a result and not proposed yet; page by page', async () => {
    const all = await read({ limit: 100 });
    const open = await read({ open: true, limit: 100 });
    expect(all.controls).toHaveLength(all.total);
    expect(open.open).toBe(all.controls.filter((c) => !c.result).length);
    expect(open.open).toBeGreaterThan(0);
    expect(open.open).toBeLessThan(all.total);
    const first = await read({ open: true, limit: 1 });
    expect(first.more).toBe(true);
    expect((await read({ open: true, limit: 1, offset: 1 })).controls[0]!.id).toBe(open.controls[1]!.id);
    await propose([result(first.controls[0]!.id)]);
    const after = await read({ open: true, limit: 100 });
    expect(after.controls.map((c) => c.id)).toEqual(open.controls.slice(1).map((c) => c.id));
    expect((await read({ limit: 100 })).controls.find((c) => c.id === first.controls[0]!.id)!.proposed).toBe(true);
    // Rejected, it is open again.
    await reject([proposals()[0]!.id]);
    expect((await read({ open: true })).open).toBe(open.open);
  });

  it('leaves out what the plan excludes; without methods nothing is said to need a person; other plans do not count', async () => {
    const [a] = await detailed();
    const record = await thePlan();
    const { inScope } = await read();
    const next = structuredClone(record.artifact);
    const [system] = (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()).filter((s) => s.artifact.metadata.title === 'Domänen-Controller');
    const [component] = system!.artifact.systemImplementation.components;
    next.assessmentSubjects!.find((s) => s.type === 'component')!.excludeSubjects = [{ subjectUuid: component!.uuid, type: 'component' }];
    next.localDefinitions!.objectivesAndMethods!.find((o) => o.controlId === a)!.parts = [{ id: 'o1', name: 'assessment-objective', prose: 'First' }];
    await plans().update(record.uuid, next);
    const second = structuredClone(next);
    second.uuid = crypto.randomUUID();
    await plans().create({ uuid: second.uuid, type: 'assessmentPlan', origin: 'user', artifact: second });
    await run('propose_results', { plan: second.uuid, tool: 'Claude', results: [result(a)] });
    const now = await run<Read>('get_assessment_plan', { plan: record.uuid });
    expect(now.inScope.components).toEqual(inScope.components.slice(1));
    expect(now.controls.find((c) => c.id === a)).toMatchObject({ methods: [], forPeople: false, proposed: false });
  });

  it('only what the user shared, and no word that there is more', async () => {
    const { uuid } = await thePlan();
    sharing = { all: false, ssps: [] };
    await expect(run('get_assessment_plan', { plan: uuid })).rejects.toThrow(/among what the user shared/);
    const ssps = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    sharing = { all: false, ssps: [ssps.find((s) => s.artifact.metadata.title === 'Domänen-Controller')!.uuid] };
    expect((await run<Read>('get_assessment_plan', { plan: uuid })).plan.uuid).toBe(uuid);
  });
});

describe('reporting (TEST-AUDIT-02)', () => {
  const made = async (id: string) => (await results().get(id))!;

  it('per objective; one without a report means not checked, and the user sees the planned methods', async () => {
    const [a] = await detailed();
    const { assessment } = await propose([result(a, { objective: 'o1', method: 'TEST' })]);
    expect(proposals()[0]).toMatchObject({ kind: 'result', planned: ['EXAMINE'], after: { state: 'not-checked', methods: ['TEST'] } });
    await accept([proposals()[0]!.id]);
    expect(resultRowsOf((await made(assessment)).artifact).find((r) => r.controlId === a)).toMatchObject({ state: 'not-assessed', notChecked: expect.stringContaining('o2') });
    expect((await checkRecordCompliance(await made(assessment))).status).toBe('compliant');
  });

  it('an objective the control does not have is named and not counted', async () => {
    const [a] = await detailed();
    expect(await propose([result(a, { objective: 'nope' })])).toMatchObject({ proposed: 0, unknown: [`${a} (nope)`] });
  });

  it('what could not be checked keeps its reason; accepted, it is not open any more', async () => {
    const { controls, open } = await read({ open: true });
    const { assessment } = await propose([result(controls[0]!.id, { state: 'not-checked', evidence: 'No access' })]);
    await accept([proposals()[0]!.id]);
    expect(resultRowsOf((await made(assessment)).artifact).find((r) => r.controlId === controls[0]!.id)).toMatchObject({ state: 'not-assessed', notChecked: 'No access' });
    expect((await read({ open: true })).open).toBe(open - 1);
    expect((await read({ limit: 100 })).controls.find((c) => c.id === controls[0]!.id)!.result).toMatchObject({ state: 'not-checked' });
  });

  it('several calls are one assessment, also when the first was accepted meanwhile', async () => {
    const { controls } = await read({ limit: 100 });
    const { assessment } = await propose([result(controls[0]!.id)]);
    await accept([proposals()[0]!.id]);
    const before = (await results().getAll()).length;
    expect((await propose([result(controls[1]!.id)], { assessment })).assessment).toBe(assessment);
    await accept(proposals().map((p) => p.id));
    expect(await results().getAll()).toHaveLength(before);
    expect(resultRowsOf((await made(assessment)).artifact).filter((r) => r.state === 'satisfied').map((r) => r.controlId).sort()).toEqual([controls[0]!.id, controls[1]!.id].sort());
  });

  it('each result names the tool that found it, also when all are accepted at once', async () => {
    const { controls } = await read({ limit: 100 });
    const { assessment } = await propose([result(controls[0]!.id)], { tool: 'nmap 7.9' });
    await propose([result(controls[1]!.id)], { tool: 'OpenSCAP 1.4', assessment });
    await accept(proposals().map((p) => p.id));
    const { artifact } = await made(assessment);
    const tools = new Map(resultRowsOf(artifact).map((r) => [r.controlId, r.tool]));
    expect([tools.get(controls[0]!.id), tools.get(controls[1]!.id)]).toEqual(['nmap 7.9', 'OpenSCAP 1.4']);
    expect(artifact.metadata.title).toContain('nmap 7.9, OpenSCAP 1.4');
  });

  it('a second report on a control replaces the open one', async () => {
    const { controls } = await read({ limit: 100 });
    const { assessment } = await propose([result(controls[0]!.id)]);
    await propose([result(controls[0]!.id, { state: 'not-satisfied', evidence: 'looked again' })], { assessment });
    expect(proposals()).toHaveLength(1);
    expect(proposals()[0]).toMatchObject({ after: { state: 'not-satisfied', evidence: 'looked again' } });
  });

  it('nobody can add to the assessment of somebody else', async () => {
    const { controls } = await read({ limit: 100 });
    const { assessment } = await propose([result(controls[0]!.id)]);
    source = 'another program';
    await expect(propose([result(controls[1]!.id)], { assessment })).rejects.toThrow(/assessment/);
    source = 'claude-code 2.1';
    const byHand = (await results().getAll())[0]!.uuid;
    await expect(propose([result(controls[1]!.id)], { assessment: byHand })).rejects.toThrow(/assessment/);
    await expect(run('propose_results', { plan: 'A008', tool: 'Claude', results: [result(controls[1]!.id)], assessment })).rejects.toThrow(/assessment/);
  });
});
