/**
 * What an AI client or a tool can ask TALOS (prototype, ADR-0092): find, read, propose. Nothing is stored before the user accepts, and
 * what changed meanwhile is not overwritten. Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { resultRowsOf } from '@/data/assessmentResultsGeneration';
import { useAssetsStore } from '@/features/assets/store';
import { OPERATIONS, runOperation } from '@/features/automation/operations';
import { accept, reject, useProposals } from '@/features/automation/proposals';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { SystemSecurityPlan } from '@/models/ssp';

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const server = async () => (await ssps().getAll()).find((r) => r.artifact.metadata.title === 'Domänen-Controller')!;
const run = (name: string, args: unknown) => runOperation(name, args, 'test') as Promise<never>;
const proposals = () => useProposals.getState().proposals;
const statusOf = async (controlId: string) => (await server()).artifact.controlImplementation.implementedRequirements.find((r) => r.controlId === controlId)!.byComponents![0]!;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useProposals.setState({ proposals: [] });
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

describe('a proposed implementation', () => {
  const planned = async () => ((await run('get_ssp_controls', { ssp: 'S001', status: 'planned' })) as { controls: { id: string }[] }).controls[0]!.id;
  it('changes nothing until it is accepted, and then only what it says', async () => {
    const control = await planned();
    const before = await statusOf(control);
    const answer: { proposed: number } = await run('propose_implementation', { ssp: 'S001', reason: 'Checked with a script', changes: [{ control, status: 'implemented' }] });
    expect(answer.proposed).toBe(1);
    expect(await statusOf(control)).toEqual(before);
    expect(proposals()).toMatchObject([{ source: 'test', reason: 'Checked with a script', state: 'open', before: { status: 'planned' }, after: { status: 'implemented' } }]);

    await accept(proposals()[0]!.id);
    expect(await statusOf(control)).toEqual({ ...before, implementationStatus: { ...before.implementationStatus, state: 'implemented' } });
    expect(proposals()[0]!.state).toBe('accepted');
    expect((await checkRecordCompliance(await server())).status).toBe('compliant');
    await accept(proposals()[0]!.id); // a second click
    expect(proposals()[0]!.state).toBe('accepted');
  });

  it('does not overwrite what changed since', async () => {
    const control = await planned();
    await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, description: 'new' }] });
    const record = await server();
    const next = structuredClone(record.artifact);
    next.controlImplementation.implementedRequirements.find((r) => r.controlId === control)!.byComponents![0]!.description = 'typed by the user';
    await ssps().update(record.uuid, next);
    await accept(proposals()[0]!.id);
    expect(proposals()[0]!.state).toBe('outdated');
    expect((await statusOf(control)).description).toBe('typed by the user');
  });

  it('rejected, it is gone for good', async () => {
    const control = await planned();
    const before = await statusOf(control);
    await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, status: 'implemented' }] });
    reject(proposals()[0]!.id);
    await accept(proposals()[0]!.id);
    expect(proposals()[0]!.state).toBe('rejected');
    expect(await statusOf(control)).toEqual(before);
  });

  it('says which controls it does not know and proposes the others; what changes nothing is no proposal', async () => {
    const control = await planned();
    const answer = await run('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control, status: 'implemented' }, { control: 'XX.1', status: 'implemented' }, { control, status: 'planned' }] });
    expect(answer).toMatchObject({ proposed: 1, unknown: ['XX.1'], unchanged: 1 });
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
  await accept(proposals()[0]!.id);
  const saved = (await server()).artifact.controlImplementation.implementedRequirements[0]!.byComponents!;
  expect(saved.map((b) => b.description === 'y')).toEqual(saved.map((b) => b.componentUuid === other.uuid));
});

it('proposed results go into the results of the plan, with who assessed', async () => {
  const { controls }: { controls: { id: string }[] } = await run('get_ssp_controls', { ssp: 'S001' });
  const control = controls[0]!.id;
  await run('propose_results', { plan: 'S001', tool: 'openscap 1.4', results: [{ control, state: 'not-satisfied', evidence: 'Port 445 is open', date: '2027-01-05' }] });
  const old = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
  await accept(proposals()[0]!.id);
  const now = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
  expect(now).toHaveLength(old.length + 1); // a new assessment; what was assessed before stays as it was
  expect(now).toEqual(expect.arrayContaining(old));
  const rows = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll()).flatMap((r) => resultRowsOf(r.artifact));
  expect(rows.find((r) => r.controlId === control && r.date === '2027-01-05')).toMatchObject({ state: 'not-satisfied', evidence: 'Port 445 is open (openscap 1.4)' });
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
