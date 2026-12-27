/**
 * What an AI client or a tool can ask TALOS (ADR-0092): find, read, propose. It reads what the user shared, nothing is
 * stored before the user accepts, what changed meanwhile is not overwritten, and the document remembers it. Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { resultRowsOf } from '@/data/assessmentResultsGeneration';
import { useAssetsStore } from '@/features/assets/store';
import { OPERATIONS, runOperation } from '@/features/automation/operations';
import { accept } from '@/features/automation/accept';
import { refreshAutomation, reject, setSharing, useAutomation } from '@/features/automation/store';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Sharing } from '@/features/automation/store';

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const server = async () => (await ssps().getAll()).find((r) => r.artifact.metadata.title === 'Domänen-Controller')!;
const ALL = { all: true, ssps: [] };
let sharing: Sharing = ALL;
const run = (name: string, args: unknown) => runOperation(name, args, 'test', sharing) as Promise<never>;
const proposals = () => useAutomation.getState().proposals;
const statusOf = async (controlId: string) => (await server()).artifact.controlImplementation.implementedRequirements.find((r) => r.controlId === controlId)!.byComponents![0]!;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  sharing = ALL;
  await refreshAutomation();
  await useAssetsStore.getState().loadExample('merge');
});

it('finds documents and assets by words, all of them', async () => {
  const found: { type: string; title: string; id: string }[] = await run('search', { text: 'domänen controller' });
  expect(found.map((f) => f.type)).toEqual(expect.arrayContaining(['systemSecurityPlan', 'profile', 'assessmentPlan', 'asset']));
  expect(await run('search', { text: 'wiki domänen' })).toEqual([]);
  expect(await run('search', { text: '', limit: 3 })).toHaveLength(3);
});

it('reads the controls of an SSP by uuid or asset, filtered by status', async () => {
  const { uuid } = await server();
  const all: { controls: { id: string; status: string; descriptions: unknown[] }[]; ssp: { uuid: string } } = await run('get_ssp_controls', { ssp: uuid });
  expect(all.controls).toHaveLength(18);
  expect(all.controls[0]!.descriptions.length).toBeGreaterThan(0);
  const byAsset: typeof all = await run('get_ssp_controls', { ssp: 'S001', status: 'planned' });
  expect(byAsset.ssp.uuid).toBe(uuid);
  expect(byAsset.controls.length).toBeGreaterThan(0);
  expect(byAsset.controls.every((c) => c.status === 'planned')).toBe(true);
});

it('reads the controls of an SSP in parts, 20 at once', async () => {
  const { uuid } = await server();
  type Part = { total: number; more: boolean; controls: { id: string }[] };
  const first: Part = await run('get_ssp_controls', { ssp: uuid, limit: 10 });
  const rest: Part = await run('get_ssp_controls', { ssp: uuid, offset: 10 });
  expect([first.more, rest.more, first.total]).toEqual([true, false, 18]);
  expect(new Set([...first.controls, ...rest.controls].map((c) => c.id)).size).toBe(18);
});

describe('results and actions (ADR-0116 §5)', () => {
  type Results = { results: { uuid: string }; total: number; more: boolean; controls: { state: string; evidence: string; label: string }[] };
  type Poam = { poam: { uuid: string }; total: number; items: { title: string; state: string; overdue: boolean; role: string }[]; registerRisksLeftOut: number };

  it('the last results of an asset, filtered by state', async () => {
    const all: Results = await run('get_assessment_results', { results: 'S001' });
    expect(all.controls.length).toBeGreaterThan(0);
    const failed: Results = await run('get_assessment_results', { results: all.results.uuid, state: 'not-satisfied' });
    expect(failed.total).toBeGreaterThan(0);
    expect(failed.total).toBeLessThan(all.total);
    expect(failed.controls.every((c) => c.state === 'not-satisfied' && c.evidence !== '')).toBe(true);
  });

  it('the actions of an asset: overdue ones marked, roles but no people', async () => {
    const poam: Poam = await run('get_poam', { poam: 'S001' });
    expect(poam.items.length).toBeGreaterThan(0);
    expect(poam.items.filter((i) => i.overdue)).toHaveLength(1);
    const stored = (await ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones').get(poam.poam.uuid))!.artifact;
    const people = (stored.metadata.parties ?? []).filter((p) => p.type === 'person').map((p) => p.name!);
    expect(people.length).toBeGreaterThan(0);
    for (const name of people) expect(JSON.stringify(poam)).not.toContain(name);
    expect(((await run('get_poam', { poam: 'S001', state: 'closed' })) as Poam).items.every((i) => i.state === 'closed')).toBe(true);
  });

  it('risks of the register tell about processes: only their number is said', async () => {
    const repo = ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
    const { poam, total }: Poam = await run('get_poam', { poam: 'S001' });
    const next = structuredClone((await repo.get(poam.uuid))!.artifact);
    next.poamItems.push({ uuid: crypto.randomUUID(), title: 'Payroll stops', description: 'x', props: [{ name: 'risk-number', ns: 'https://osiris-of-iris.github.io/talos/ns', value: 'R-1' }] });
    await repo.update(poam.uuid, next);
    const after: Poam = await run('get_poam', { poam: poam.uuid });
    expect([after.total, after.registerRisksLeftOut]).toEqual([total, 1]);
    expect(JSON.stringify(after)).not.toContain('Payroll');
  });

  it('not what was not shared, and no word that it exists', async () => {
    const { results }: Results = await run('get_assessment_results', { results: 'S001' });
    const { poam }: Poam = await run('get_poam', { poam: 'S001' });
    sharing = { all: false, ssps: [] };
    await expect(run('get_assessment_results', { results: results.uuid })).rejects.toThrow(/^No assessment results/);
    await expect(run('get_poam', { poam: poam.uuid })).rejects.toThrow(/^No POA&M/);
  });
});

describe('a proposed implementation', () => {
  const planned = async () => ((await run('get_ssp_controls', { ssp: 'S001', status: 'planned' })) as { controls: { id: string }[] }).controls[0]!.id;
  it('changes nothing until it is accepted, and then only what it says', async () => {
    const control = await planned();
    const before = await statusOf(control);
    const answer: { proposed: number } = await run('propose_implementation', { ssp: 'S001', reason: 'Checked with a script', changes: [{ control, status: 'implemented' }] });
    expect(answer.proposed).toBe(1);
    expect(await statusOf(control)).toEqual(before);
    expect(proposals()).toMatchObject([{ source: 'test', reason: 'Checked with a script', state: 'open', before: { status: 'planned' }, after: { status: 'implemented' } }]);

    await accept([proposals()[0]!.id]);
    expect(await statusOf(control)).toEqual({ ...before, implementationStatus: { ...before.implementationStatus, state: 'implemented' } });
    expect(proposals()[0]!.state).toBe('accepted');
    expect((await checkRecordCompliance(await server())).status).toBe('compliant');
    const [entry] = (await server()).artifact.metadata.revisions!;
    expect(entry).toMatchObject({ version: (await server()).artifact.metadata.version });
    expect(entry!.remarks).toMatch(/planned → implemented/);
    expect(entry!.remarks).toMatch(/proposed by test: Checked with a script/);
    await accept([proposals()[0]!.id]); // a second click
    expect(proposals()[0]!.state).toBe('accepted');
  });

  it('does not overwrite what changed since', async () => {
    const control = await planned();
    await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, description: 'new' }] });
    const record = await server();
    const next = structuredClone(record.artifact);
    next.controlImplementation.implementedRequirements.find((r) => r.controlId === control)!.byComponents![0]!.description = 'typed by the user';
    await ssps().update(record.uuid, next);
    await accept([proposals()[0]!.id]);
    expect(proposals()[0]!.state).toBe('outdated');
    expect((await statusOf(control)).description).toBe('typed by the user');
  });

  it('rejected, it is gone for good', async () => {
    const control = await planned();
    const before = await statusOf(control);
    await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, status: 'implemented' }] });
    await reject([proposals()[0]!.id]);
    await accept([proposals()[0]!.id]);
    expect(proposals()[0]!.state).toBe('rejected');
    expect(await statusOf(control)).toEqual(before);
  });

  it('says which controls it does not know and proposes the others; what changes nothing is no proposal', async () => {
    const control = await planned();
    const answer = await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, status: 'implemented' }, { control: 'XX.1', status: 'implemented' }, { control, status: 'planned' }] });
    expect(answer).toMatchObject({ proposed: 1, unknown: ['XX.1'], unchanged: 1 });
  });
});

describe('what a model on this computer gets slightly wrong (ADR-0116 §8)', () => {
  type Answer = { proposed: number; note: string; unknown: string[]; nameTheComponent: { control: string; components: string[] }[] };
  const change = (args: object, ssp = 'S001') => run('propose_implementation', { ssp, reason: 'r', changes: [{ description: 'New text', ...args }] }) as Promise<Answer>;
  const first = async () => (await server()).artifact.controlImplementation.implementedRequirements[0]!;

  it('without a proposal it does not say that there is one to check', async () => {
    const answer = await change({ control: 'XX.1' });
    expect(answer).toMatchObject({ proposed: 0, unknown: ['XX.1'] });
    expect(answer.note).toMatch(/No proposal was made.*Do not tell the user that there is one/);
    expect(answer.note).not.toMatch(/check each proposal/);
    // The example comes without BSI's catalog, and only that knows labels such as DET.3.2.
    expect(answer.note).toMatch(/catalog.*is not in TALOS.*id/);
    expect((await change({ control: (await first()).controlId })).note).toMatch(/check each proposal/);
  });

  it('takes the label with the title or in other letters, and the only component whatever it is called', async () => {
    const { controlId } = await first();
    expect((await change({ control: `${controlId} Wartung` })).proposed).toBe(1);
    expect((await change({ control: ` ${controlId.toUpperCase()}` })).proposed).toBe(1);
    expect((await change({ control: controlId, component: 'S001' })).proposed).toBe(1);
    // The start of another label is not enough.
    expect((await change({ control: controlId.slice(0, -1) })).proposed).toBe(0);
  });

  it('finds a document by its title, but not when two have it', async () => {
    const { controlId } = await first();
    expect((await change({ control: controlId }, 'domänen-controller')).proposed).toBe(1);
    const twin = structuredClone((await server()).artifact);
    twin.uuid = crypto.randomUUID();
    await ssps().create({ uuid: twin.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: twin });
    await expect(change({ control: controlId }, 'Domänen-Controller')).rejects.toThrow(/No SSP/);
    sharing = { all: false, ssps: [] };
    await expect(change({ control: controlId }, 'Finanzbuchhaltung')).rejects.toThrow(/No SSP/);
  });

  it('a control nobody described yet can get a description, for the system itself', async () => {
    const record = await server();
    const next = structuredClone(record.artifact);
    const requirement = next.controlImplementation.implementedRequirements[0]!;
    delete requirement.byComponents;
    await ssps().update(record.uuid, next);
    expect((await change({ control: requirement.controlId, status: 'planned' })).proposed).toBe(1);
    const p = proposals().at(-1)!;
    const system = next.systemImplementation.components.find((c) => c.type === 'this-system')!;
    expect(p).toMatchObject({ component: { uuid: system.uuid }, before: { description: '' } });
    await accept([p.id]);
    expect((await first()).byComponents).toMatchObject([{ componentUuid: system.uuid, description: 'New text', implementationStatus: { state: 'planned' } }]);
    expect((await checkRecordCompliance(await server())).status).toBe('compliant');
  });
});

it('asks which component is meant when several describe the control', async () => {
  const record = await server();
  const next = structuredClone(record.artifact);
  const [first] = next.controlImplementation.implementedRequirements;
  const other = { ...next.systemImplementation.components[0]!, uuid: crypto.randomUUID(), title: 'Second component' };
  next.systemImplementation.components.push(other);
  first!.byComponents!.push({ uuid: crypto.randomUUID(), componentUuid: other.uuid, description: 'x' });
  await ssps().update(record.uuid, next);
  const change = { control: first!.controlId, description: 'y' };
  expect(await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [change] })).toMatchObject({ proposed: 0, nameTheComponent: [{ control: first!.controlId, components: expect.arrayContaining(['Second component']) }] });
  await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ ...change, component: 'Second component' }] });
  await accept([proposals()[0]!.id]);
  const saved = (await server()).artifact.controlImplementation.implementedRequirements[0]!.byComponents!;
  expect(saved.map((b) => b.description === 'y')).toEqual(saved.map((b) => b.componentUuid === other.uuid));
});

it('proposed results become results of the plan', async () => {
  const { controls }: { controls: { id: string }[] } = await run('get_ssp_controls', { ssp: 'S001' });
  const control = controls[0]!.id;
  await run('propose_results', { plan: 'S001', tool: 'openscap 1.4', results: [{ control, state: 'not-satisfied', evidence: 'Port 445 is open', date: '2026-12-05', method: 'TEST' }] });
  const old = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
  await accept([proposals()[0]!.id]);
  const now = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
  expect(now).toHaveLength(old.length + 1); // a new assessment; what was assessed before stays as it was
  expect(now).toEqual(expect.arrayContaining(old));
  const rows = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).flatMap((r) => resultRowsOf(r.artifact));
  expect(rows.find((r) => r.controlId === control && r.date === '2026-12-05')).toMatchObject({ state: 'not-satisfied', evidence: 'Port 445 is open', used: ['TEST'], tool: 'openscap 1.4' });
});

it('all results of one call are accepted at once, as one assessment by the user, which says where it comes from', async () => {
  const { controls }: { controls: { id: string }[] } = await run('get_ssp_controls', { ssp: 'S001' });
  await run('propose_results', { plan: 'S001', tool: 'openscap 1.4', results: controls.map((c, i) => ({ control: c.id, state: i ? 'satisfied' : 'not-satisfied', evidence: `line ${i}`, date: '2026-12-05' })) });
  await accept(proposals().map((p) => p.id));
  expect(proposals().every((p) => p.state === 'accepted')).toBe(true);
  const made = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).filter((r) => r.artifact.metadata.title.includes('openscap'));
  expect(made).toHaveLength(1);
  expect(resultRowsOf(made[0]!.artifact).filter((r) => r.date === '2026-12-05')).toHaveLength(18);
  // A tool that does not say how it assessed: nobody knows.
  expect(resultRowsOf(made[0]!.artifact).find((r) => r.date === '2026-12-05')!.used).toEqual(['UNKNOWN']);
  expect(made[0]!.artifact.metadata.revisions).toHaveLength(1);
  expect(made[0]!.artifact.metadata.revisions![0]!.remarks).toMatch(/18 .*openscap 1\.4/);
  expect((await checkRecordCompliance(made[0]!)).status).toBe('compliant');

  // And from there to actions: in the POA&M the system has (ADR-0101 §1), which gets no second item for a control.
  const poams = ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
  const before = await poams.getAll();
  const failed = (p: StoredArtifact<PlanOfActionAndMilestones>) => p.artifact.poamItems.filter((i) => JSON.stringify(i.props).includes(controls[0]!.id));
  expect(before.flatMap(failed)).toEqual([]);
  await run('propose_poam', { results: made[0]!.uuid, reason: 'One control failed' });
  expect(await poams.getAll()).toEqual(before);
  await accept([proposals().at(-1)!.id]);
  const after = await poams.getAll();
  expect(after).toHaveLength(before.length);
  const [poam] = after.filter((p) => failed(p).length === 1);
  expect(poam!.artifact.metadata.revisions![0]!.remarks).toMatch(/proposed by test: One control failed[^]*added/);
  expect((await checkRecordCompliance(poam!)).status).toBe('compliant');

  // Without one it becomes a new document.
  for (const p of after) await poams.delete(p.uuid);
  await run('propose_poam', { results: made[0]!.uuid, reason: 'Again' });
  await accept([proposals().at(-1)!.id]);
  const [created] = await poams.getAll();
  expect(created!.artifact.poamItems).toHaveLength(1);
  expect(created!.artifact.metadata.revisions![0]!.remarks).toMatch(/proposed by test: Again/);
});

it('a proposed plan is written when it is accepted; one without failed controls gets no POA&M', async () => {
  const plans = () => ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll();
  const before = await plans();
  // Without BSI's catalog TALOS does not know what the controls ask for.
  await expect(run('propose_plan', { ssp: 'S001', title: 'Audit 2027', reason: 'Yearly' })).rejects.toThrow(/catalog/);
  const ids = (await server()).artifact.controlImplementation.implementedRequirements.map((r) => r.controlId);
  const metadata = { title: 'Catalog', version: '1', oscalVersion: '1.2.3', lastModified: '2026-01-01T00:00:00Z' };
  await ArtifactRepository.forType('catalog').create({ uuid: crypto.randomUUID(), type: 'catalog', origin: 'library', artifact: { uuid: crypto.randomUUID(), metadata, controls: ids.map((id) => ({ id, title: id })) } });
  await run('propose_plan', { ssp: 'S001', title: 'Audit 2027', reason: 'Yearly' });
  expect(await plans()).toHaveLength(before.length);
  await accept([proposals()[0]!.id]);
  expect(proposals()[0]).toMatchObject({ kind: 'document', type: 'assessmentPlan', state: 'accepted' });
  const plan = (await plans()).find((p) => p.artifact.metadata.title.startsWith('Audit 2027'))!;
  expect(plan.artifact.metadata.revisions![0]!.remarks).toMatch(/proposed by test: Yearly/);

  const { controls }: { controls: { id: string }[] } = await run('get_ssp_controls', { ssp: 'S001' });
  await run('propose_results', { plan: 'S001', tool: 'clean scan', results: [{ control: controls[0]!.id, state: 'satisfied', evidence: 'e' }] });
  await accept([proposals().at(-1)!.id]);
  const clean = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).find((r) => r.artifact.metadata.title.includes('clean scan'))!;
  await expect(run('propose_poam', { results: clean.uuid, reason: 'r' })).rejects.toThrow(/not satisfied/);
});

describe('what the user shared', () => {
  it('nothing at first: only what BSI publishes is found', async () => {
    sharing = useAutomation.getState().sharing;
    expect(sharing).toEqual({ all: false, ssps: [] });
    expect(await run('search', { text: '' })).toEqual([]);
    await expect(run('get_ssp_controls', { ssp: 'S001' })).rejects.toThrow(/shared/);
    await expect(run('propose_results', { plan: 'S001', tool: 't', results: [{ control: 'c', state: 'satisfied', evidence: 'e' }] })).rejects.toThrow(/shared/);
  });
  it('one SSP: that one and what belongs to it, and no word that there are others', async () => {
    const { uuid } = await server();
    sharing = { all: false, ssps: [uuid] };
    const found: { type: string; title: string }[] = await run('search', { text: '' });
    expect([...new Set(found.map((f) => f.type))].sort()).toEqual(['assessmentPlan', 'assessmentResults', 'asset', 'planOfActionAndMilestones', 'profile', 'systemSecurityPlan']);
    expect(found.filter((f) => f.type === 'asset')).toEqual([{ type: 'asset', id: 'S001', title: 'Domänen-Controller' }]);
    expect(found.every((f) => /Domänen/.test(f.title))).toBe(true);
    const other = (await ssps().getAll()).find((r) => r.uuid !== uuid)!;
    const refusal = async (ssp: string) => run('get_ssp_controls', { ssp }).then(String, (e: Error) => e.message.replace(ssp, '…'));
    expect(await refusal(other.uuid)).toBe(await refusal('not-there-at-all'));
  });
});

it('choice and proposals are still there after a reload', async () => {
  const { uuid } = await server();
  await setSharing({ all: false, ssps: [uuid] });
  const planned = ((await run('get_ssp_controls', { ssp: 'S001', status: 'planned' })) as { controls: { id: string }[] }).controls[0]!.id;
  await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control: planned, status: 'implemented' }] });
  useAutomation.setState({ sharing: { all: true, ssps: [] }, proposals: [] });
  await refreshAutomation();
  expect(useAutomation.getState().sharing).toEqual({ all: false, ssps: [uuid] });
  expect(proposals()).toHaveLength(1);
});

it('two tabs that accept the same proposal do it once', async () => {
  const { controls }: { controls: { id: string }[] } = await run('get_ssp_controls', { ssp: 'S001' });
  await run('propose_results', { plan: 'S001', tool: 'twice', results: [{ control: controls[0]!.id, state: 'satisfied', evidence: 'e' }] });
  const [{ id }] = proposals() as unknown as [{ id: string }];
  const stale = useAutomation.getState();
  await accept([id]);
  useAutomation.setState(stale); // the other tab has not heard of it
  await accept([id]);
  expect((await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).filter((r) => r.artifact.metadata.title.includes('twice'))).toHaveLength(1);
});

describe('what does not fit is refused', () => {
  it.each([
    ['an unknown operation', 'delete', {}],
    ['a missing argument', 'propose_implementation', { ssp: 'S001', changes: [] }],
    ['an argument nobody asked for', 'search', { text: 'x', sql: '1' }],
    ['a status OSCAL does not know', 'propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control: 'c', status: 'done' }] }],
    ['an SSP that is not there', 'get_ssp_controls', { ssp: 'nope' }],
  ])('%s', async (_n, name, args) => {
    await expect(run(name, args)).rejects.toThrow();
    expect(proposals()).toEqual([]);
  });
  it('the write operations are the ones that propose', () => {
    expect(OPERATIONS.filter((o) => o.write).every((o) => o.name.startsWith('propose_'))).toBe(true);
  });
});

describe('results a tool should not have sent like this', () => {
  const firstControl = async () => ((await run('get_ssp_controls', { ssp: 'S001' })) as { controls: { id: string; label: string }[] }).controls[0]!;

  it('several for one control are one proposal: a failure stays a failure, all evidence is kept', async () => {
    const { id, label } = await firstControl();
    const rule = (control: string, state: string, evidence: string, date: string) => ({ control, state, evidence, date });
    await run('propose_results', {
      plan: 'S001',
      tool: 'many rules',
      results: [rule(id, 'satisfied', 'rule 1', '2026-12-01'), rule(label, 'not-satisfied', 'rule 2', '2026-12-02'), rule(id, 'satisfied', 'rule 3', '2026-12-01')],
    });
    expect(proposals()).toHaveLength(1);
    await accept(proposals().map((p) => p.id));
    const made = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).find((r) => r.artifact.metadata.title.includes('many rules'))!;
    expect(resultRowsOf(made.artifact).find((r) => r.controlId === id)).toMatchObject({
      state: 'not-satisfied',
      date: '2026-12-02',
      evidence: 'not-satisfied: rule 2\n\nsatisfied: rule 1\n\nsatisfied: rule 3',
    });
  });

  it.each(['2030-02-31', '2999-01-01', '2026-02-30'])('the date %s is refused, and nothing is proposed', async (date) => {
    const { id } = await firstControl();
    await expect(run('propose_results', { plan: 'S001', tool: 't', results: [{ control: id, state: 'satisfied', evidence: 'e', date }] })).rejects.toMatchObject({ code: 'result-date', params: { date } });
    expect(proposals()).toHaveLength(0);
  });
});
