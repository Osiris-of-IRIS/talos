/**
 * The pages of the risk register (ADR-0114): from a process with a high need to a risk that its owner rates, the management approves and that is
 * then done; the method with its approval; the approval of the protection need; risks of controls in the same list; the POA&M leaves the
 * decisions to the register; the reminder. Decision IDs: ADR-0001, ADR-0114, ADR-0110. Covers TEST-REG-04.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests, getDb } from '@/data/db';
import { savePeople } from '@/data/peopleStore';
import { acceptRisk, closeItem } from '@/data/poamDecisions';
import { addItems, newPoam } from '@/data/poamGeneration';
import { saveProcess, useProcessData } from '@/data/processStore';
import { endedContentApprovals, riskHome } from '@/data/riskHome';
import { addRisks, approveRisk, registerRisks, submitRisk } from '@/data/riskRegister';
import { analyse, classify } from '@/data/riskApproval';
import { riskRows } from '@/data/riskRows';
import { nextSteps } from '@/data/relatedDocuments';
import { useAssetsStore } from '@/features/assets/store';
import { checkNow } from '@/features/notifications/watch';
import { PoamDetailPage } from '@/features/poams/PoamDetailPage';
import { PoamEditorPage } from '@/features/poams/PoamEditorPage';
import { RisksPage } from '@/features/poams/RisksPage';
import { ProcessesPage } from '@/features/processes/ProcessesPage';
import { RiskPage } from '@/features/risks/RiskPage';
import { needFinder } from '@/features/risks/riskData';
import { RiskRegisterPage } from '@/features/risks/RiskRegisterPage';
import type { Asset } from '@/models/asset';
import type { BusinessProcess } from '@/models/businessProcess';
import { monthsBefore, utcToday } from '@/models/day';
import { approvalOf, needDigest, withApproval } from '@/models/managementApproval';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, RISK_LEVELS } from '@/models/riskLevel';
import { METHOD_TEXTS, methodOf, withMethod, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';
import { ToastProvider } from '@/shared/toast';
import { seed } from '../assessmentFixtures';

vi.mock('@/data/threatCatalogLoader', () => ({
  loadThreatCatalog: async () => ({ fromCache: false, rows: [['G 0.1', 'Fire'], ['G 0.14', 'Spying'], ['G 0.25', 'Failure']].map(([id, title]) => ({ id, title, definition: '', uuid: id })) }),
}));

const TODAY = utcToday();
const grades = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, { name: id, criterion: '' }]));
const LATER = monthsBefore(TODAY, -3);
const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const poams = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
const asset = (assetId: string, over: Partial<Asset> = {}): Asset => ({ assetId, name: `Asset ${assetId}`, assetType: 't', description: '', securitySensitivityLevel: 'normal', informationTypes: '', ...over });
const PROCESS: BusinessProcess = {
  uuid: 'u1', id: 'P1', name: 'Production', responsible: 'Nora Feldkamp', purpose: 'Makes', assets: ['A1'], informationTypes: [], order: 1,
  needs: { confidentiality: { need: 'normal', reason: '' }, integrity: { need: 'normal', reason: '' }, availability: { need: 'high', reason: 'Contracts' } },
};
let home = '';

/** The SSP "Web 1" stands for the ISMS. */
async function workspace(isms = true) {
  const { good } = await seed();
  home = good.uuid;
  if (isms) {
    const { artifact } = (await ssps().get(home))!;
    await ssps().update(home, { ...artifact, systemCharacteristics: { ...artifact.systemCharacteristics, props: withTalosProp(undefined, TALOS_PROP.bootstrapSource, 'isms') } });
  }
  await savePeople({ roles: [], people: [{ uuid: crypto.randomUUID(), name: 'Jonas Berg', roleIds: ['authorizing-official'] }, { uuid: crypto.randomUUID(), name: 'Nora Feldkamp', roleIds: ['risk-owner'] }] });
  await useAssetsStore.getState().saveAssets([asset('A1'), asset('A2', { responsible: 'Facility' })]);
  await saveProcess(PROCESS);
}
const open = (path: string) =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/risks" element={<RiskRegisterPage />} />
          <Route path="/risks/:poam/:key" element={<RiskPage />} />
          <Route path="/processes" element={<ProcessesPage />} />
          <Route path="/poams/:uuid" element={<PoamDetailPage />} />
          <Route path="/poams/:uuid/edit" element={<PoamEditorPage />} />
          <Route path="/poams/:uuid/risks" element={<RisksPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
/** Of the dialog, when there is one over a form. */
const confirm = () => userEvent.click(screen.getAllByTestId('decision-confirm').at(-1)!);
const DRAFT = { title: 'Fire: Production', subject: { kind: 'process' as const, id: 'u1', name: 'P1 Production' }, threats: ['G 0.1'], goals: ['availability' as const], description: 'Fire stops it.', inPlace: '' };
const person = (name: string) => ({ uuid: crypto.randomUUID(), type: 'person' as const, name });
const RATED = {
  title: 'Fire: Production', by: person('Nora Feldkamp'), description: 'Fire stops it.', threats: ['G 0.1'], goals: ['availability' as const], inPlace: '', likelihood: 'rare' as const, impact: 'considerable' as const,
  impactReason: 'One site', treatment: 'mitigate' as const, measures: 'Second site', due: LATER, residualLikelihood: 'rare' as const, residualImpact: 'limited' as const,
};
async function withRisk(change: (poam: PlanOfActionAndMilestones, key: string) => PlanOfActionAndMilestones = (p) => p): Promise<{ poam: string; key: string }> {
  const poam = newPoam({ title: 'Plan', sspUuid: home, sspTitle: 'Web 1' }, (p) => void Object.assign(p, addRisks(p, [DRAFT], 0)));
  const { key } = registerRisks(poam, TODAY)[0]!;
  await poams().create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: change(poam, key) });
  return { poam: poam.uuid, key };
}
const approvedOn = (day: string, until: string) => (poam: PlanOfActionAndMilestones, key: string) =>
  approveRisk(submitRisk(poam, key, RATED, { day }), key, { by: person('Jonas Berg'), until, note: '', href: '', day });

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useProcessData.setState({ data: null });
  useAssetsStore.setState({ assets: [], assetTypes: [] });
  await workspace();
});
afterEach(() => vi.unstubAllGlobals());

describe('From a process to a risk that is treated (TEST-REG-04)', () => {
  it('names the process, proposes threats against its goals, and adds the chosen ones with their owner', async () => {
    open('/risks?tab=missing');
    const row = await screen.findByTestId('missing-process');
    expect(row).toHaveTextContent('P1 Production Availability · no risk yet');
    expect(screen.queryAllByTestId('missing-asset')).toEqual([]); // no system lists assets yet
    await userEvent.click(within(row).getByTestId('draft-start'));
    await waitFor(() => expect(screen.getAllByTestId('draft-threat')).toHaveLength(2));
    expect(screen.getByTestId('draft-form')).not.toHaveTextContent('Spying');
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /Fire/ }));
    await userEvent.type(screen.getByTestId('draft-own'), 'Only one supplier');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('missing-process')).toHaveAttribute('data-risks', '2'));
    await userEvent.click(within(screen.getByTestId('missing-process')).getByTestId('draft-start'));
    expect(await screen.findByRole('checkbox', { name: /Fire/ })).toBeDisabled();

    const [plan] = await poams().getAll();
    expect(plan!.artifact.metadata.title).toBe('POA&M — Web 1');
    expect(registerRisks(plan!.artifact, TODAY).map((r) => [r.number, r.title, r.facts.by, r.facts.threats])).toEqual([['R-001', 'Fire: P1 Production', 'Nora Feldkamp', ['G 0.1']], ['R-002', 'Only one supplier', 'Nora Feldkamp', []]]);
  });

  it('starts one for any asset; an owner that is no person TALOS knows is a unit', async () => {
    open('/risks?tab=missing');
    await userEvent.selectOptions(await screen.findByTestId('missing-other'), 'A2');
    await userEvent.click(screen.getAllByTestId('draft-start').at(-1)!);
    await waitFor(() => expect(screen.getAllByTestId('draft-threat')).toHaveLength(3));
    await userEvent.click(screen.getByRole('checkbox', { name: /Spying/ }));
    await confirm();
    await waitFor(async () => expect(await poams().count()).toBe(1));
    const { artifact } = (await poams().getAll())[0]!;
    expect(registerRisks(artifact, TODAY)[0]).toMatchObject({ subject: { kind: 'asset', id: 'A2', name: 'Asset A2' }, facts: { by: 'Facility' } });
    expect(artifact.metadata.parties!.find((p) => p.name === 'Facility')!.type).toBe('organization');
  });

  it('is saved half filled, submitted with the authorization of its owner, approved, and done', async () => {
    const { poam, key } = await withRisk();
    open(`/risks/${poam}/${key}`);
    expect(await screen.findByTestId('risk-step')).toHaveAttribute('data-step', 'rate');
    expect(screen.getByTestId('risk-owner')).toHaveValue('Nora Feldkamp'); // the only risk owner
    await userEvent.selectOptions(screen.getByTestId('risk-likelihood'), 'rare');
    await userEvent.click(screen.getByTestId('risk-save'));
    await waitFor(async () => expect((await poams().get(poam))!.artifact.risks![0]!.characterizations).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('risk-likelihood')).toHaveValue('rare'));

    await userEvent.selectOptions(screen.getByTestId('risk-impact'), 'considerable');
    await userEvent.type(screen.getByTestId('risk-impact-reason'), 'One site');
    await userEvent.selectOptions(screen.getByTestId('risk-treatment'), 'mitigate');
    await userEvent.type(screen.getByTestId('risk-measures'), 'Second site');
    await userEvent.type(screen.getByTestId('risk-due'), LATER);
    await userEvent.selectOptions(screen.getByTestId('risk-residual-likelihood'), 'rare');
    await userEvent.selectOptions(screen.getByTestId('risk-residual-impact'), 'limited');
    expect(screen.getByTestId('risk-missing')).toHaveTextContent('the authorization of the measures');
    await userEvent.click(screen.getByTestId('risk-authorized'));
    await confirm();

    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'decide'));
    expect(screen.getByTestId('risk-analysis')).toHaveTextContent('Risk: medium, after the measures: low');
    await userEvent.click(screen.getByTestId('risk-approve'));
    expect(screen.getByTestId('approve-by')).toHaveValue('Jonas Berg');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'treat'));
    await userEvent.click(screen.getByTestId('risk-done'));
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await userEvent.type(screen.getByTestId('close-proof'), 'Contract');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'approved'));
  });

  it('is sent back, and closed when it is gone; one that does not exist is no error', async () => {
    const { poam, key } = await withRisk((p, k) => submitRisk(p, k, RATED, { day: TODAY }));
    const { unmount } = open(`/risks/${poam}/${key}`);
    await userEvent.click(await screen.findByTestId('risk-return'));
    await userEvent.type(screen.getByTestId('return-reason'), 'Too dear');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'submit'));
    expect(screen.getByTestId('risk-page')).toHaveTextContent('Sent back by Jonas Berg: Too dear');
    await userEvent.click(screen.getByTestId('risk-close'));
    await userEvent.type(screen.getByTestId('close-proof'), 'Sold');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'closed'));
    unmount();
    open(`/risks/${poam}/nope`);
    expect(await screen.findByTestId('risk-gone')).toBeInTheDocument();
  });

  it('says when its process is gone', async () => {
    const { poam, key } = await withRisk();
    await act(async () => void (await (await getDb()).clear('businessProcesses')));
    open(`/risks/${poam}/${key}`);
    expect(await screen.findByTestId('risk-subject-gone')).toBeInTheDocument();
  });
});

describe('The register (TEST-REG-04)', () => {
  it('lists risks of processes and of controls, by priority, then by level; the filter is in the address', async () => {
    const { poam } = await withRisk((p, k) => submitRisk(p, k, RATED, { day: TODAY }));
    const other = acceptRisk(newPoam({ title: 'Other' }, (p) => void addItems(p, [{ controlId: 'K1', title: 'K1 fails', description: 'x' }, { controlId: 'K2', title: 'K2 fails', description: 'x' }])), 'K1', { by: person('Nora Feldkamp'), reason: 'r', until: LATER, day: TODAY });
    await poams().create({ uuid: other.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: other });
    open('/risks');
    await waitFor(() => expect(screen.getAllByTestId('register-row').map((r) => r.dataset.step)).toEqual(['decide', 'approved']));
    const [risk, control] = screen.getAllByTestId('register-row');
    expect(risk).toHaveTextContent('R-001 Fire: Production');
    expect(risk).toHaveTextContent('medium → low');
    expect(within(risk!).getByRole('link')).toHaveAttribute('href', expect.stringContaining(`/risks/${poam}/`));
    expect(within(control!).getByRole('link')).toHaveAttribute('href', `/poams/${other.uuid}/risks`);
    await userEvent.selectOptions(screen.getByTestId('register-filter'), 'approved');
    expect(screen.getAllByTestId('register-row')).toHaveLength(1);
  });

  it('keeps the analysed risk of a control when its catalog is missing, or when the control is met by now', () => {
    const should = { id: 'K1', title: 'K1', parts: [{ name: 'statement', prose: '', props: [{ name: 'modal_verb', value: 'SOLLTE' }] }] };
    const base = newPoam({ title: 'Plan' }, (p) => void addItems(p, ['K1', 'K2'].map((controlId) => ({ controlId, title: `${controlId} fails`, description: 'x' }))));
    const key = base.poamItems[0]!.uuid!;
    const analysis = RATED;
    const poam = analyse(classify(base, [key], { kind: 'permanent', reason: 'r', due: '', day: TODAY }), key, { ...analysis, day: TODAY });
    const steps = (p: PlanOfActionAndMilestones, known = true) => riskRows([{ uuid: 'p', poam: p, system: 'S', controlOf: (id) => (known ? { ...should, id } : undefined) }], TODAY).map((r) => [r.controlId, r.step]);
    expect(steps(poam)).toEqual([['K1', 'decide']]);
    expect(steps(poam, false)).toEqual([['K1', 'decide']]);
    // It became a MUSS: nobody can accept that, so it is no risk to decide about.
    const must = structuredClone(should);
    must.parts[0]!.props[0]!.value = 'MUSS';
    expect(riskRows([{ uuid: 'p', poam, system: 'S', controlOf: (id) => ({ ...must, id }) }], TODAY)).toEqual([]);
    expect(steps(closeItem(poam, key, { proof: 'met', href: '', day: TODAY }))).toEqual([['K1', 'closed']]);
    expect(steps(acceptRisk(base, key, { by: person('Nora Feldkamp'), reason: 'r', until: LATER, day: TODAY }), false)).toEqual([['K1', 'approved']]);
  });

  it('puts the priority first, then the higher level, and what is closed last', () => {
    const drafts = ['a', 'b', 'c', 'd'].map((title) => ({ ...DRAFT, title }));
    let poam = newPoam({ title: 'Plan' }, (p) => void Object.assign(p, addRisks(p, drafts, 0)));
    const keys = registerRisks(poam, TODAY).map((r) => r.key);
    poam = submitRisk(poam, keys[1]!, { ...RATED, title: 'b', priority: 1 }, { day: TODAY });
    poam = submitRisk(poam, keys[2]!, { ...RATED, title: 'c', impact: 'existential', likelihood: 'very-frequent' }, { day: TODAY });
    poam = submitRisk(poam, keys[3]!, { ...RATED, title: 'd' }, { day: TODAY });
    poam.risks![1]!.status = 'closed';
    poam = submitRisk(poam, keys[0]!, { ...RATED, title: 'a', priority: 2 }, { day: TODAY });
    expect(riskRows([{ uuid: 'p', poam, system: 'S', controlOf: () => undefined }], TODAY).map((r) => r.title)).toEqual(['a', 'c', 'd', 'b']);
  });
});

describe('Method and approvals (TEST-REG-04)', () => {
  it('saves the proposal in the SSP of the ISMS; the management approves it; a change asks again', async () => {
    open('/risks?tab=method');
    await userEvent.selectOptions(await screen.findByTestId('method-acceptable'), 'low');
    await userEvent.selectOptions(screen.getByTestId('matrix-limited-rare'), 'very-high');
    expect(screen.getByTestId('method-save')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('can not mean less risk');
    await userEvent.selectOptions(screen.getByTestId('matrix-limited-rare'), 'low');
    await userEvent.click(screen.getByTestId('method-save'));
    const approve = await screen.findByTestId('approve-risk-method');
    await waitFor(() => expect(approve).toBeEnabled());
    expect(methodOf((await ssps().get(home))!.artifact)).toMatchObject({ acceptable: 'low', likelihood: { rare: { name: 'rare', criterion: 'every five years at most' } } });
    await userEvent.click(approve);
    await confirm();
    await waitFor(() => expect(screen.getByTestId('approval-risk-method')).toHaveAttribute('data-state', 'valid'));
    await userEvent.clear(screen.getByTestId('method-text-appetite'));
    expect(screen.getByTestId('approve-risk-method')).toBeDisabled();
    await userEvent.click(screen.getByTestId('method-save'));
    await waitFor(() => expect(screen.getByTestId('approval-risk-method')).toHaveAttribute('data-state', 'changed'));
    expect(screen.getByTestId('approval-risk-method')).toHaveTextContent('Still missing: Risk appetite');
  });

  it('without an SSP of the ISMS the user chooses one', async () => {
    const { artifact } = (await ssps().get(home))!;
    await ssps().update(home, { ...artifact, systemCharacteristics: { ...artifact.systemCharacteristics, props: [] } });
    const { unmount } = open('/risks?tab=missing');
    expect(await screen.findByTestId('missing-no-home')).toBeInTheDocument();
    expect(screen.getAllByTestId('draft-start')[0]).toBeDisabled();
    unmount();
    open('/risks?tab=method');
    await userEvent.selectOptions(await screen.findByTestId('method-home'), 'Mail');
    await userEvent.click(await screen.findByTestId('method-save'));
    await waitFor(async () => expect(riskHome(await ssps().getAll())?.artifact.metadata.title).toBe('Mail'));
  });

  it('its limit makes an exception of what is above it, and its names stand in the forms', async () => {
    const { poam, key } = await withRisk((p, k) => submitRisk(p, k, { ...RATED, residualLikelihood: 'medium', residualImpact: 'existential' }, { day: TODAY }));
    const { unmount } = open('/risks?tab=method');
    await userEvent.clear(await screen.findByTestId('method-level-high'));
    await userEvent.type(screen.getByTestId('method-level-high'), 'severe');
    await userEvent.click(screen.getByTestId('method-save'));
    await screen.findByTestId('approve-risk-method');
    unmount();
    open(`/risks/${poam}/${key}`);
    expect(await screen.findByTestId('risk-exception')).toHaveTextContent('above your limit (medium)');
    expect(screen.getByTestId('risk-analysis')).toHaveTextContent('after the measures: severe');
    await userEvent.click(screen.getByTestId('risk-approve'));
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await userEvent.type(screen.getByTestId('approve-note'), 'No other way');
    await confirm();
    await waitFor(() => expect(screen.getByTestId('risk-step')).toHaveAttribute('data-step', 'treat'));
  });

  it('the management approves need and order of the processes; a new order asks again', async () => {
    const { unmount } = open('/processes');
    await userEvent.click(await screen.findByTestId('approve-protection-need'));
    await confirm();
    await waitFor(() => expect(screen.getByTestId('approval-protection-need')).toHaveAttribute('data-state', 'valid'));
    expect(approvalOf((await ssps().get(home))!.artifact, 'protection-need')!.note).toContain('P1 Production');
    unmount();
    await saveProcess({ ...PROCESS, order: 3 });
    open('/processes');
    expect(await screen.findByTestId('approval-protection-need')).toHaveAttribute('data-state', 'changed');
  });

  it('needs a decided need first', async () => {
    await saveProcess({ ...PROCESS, needs: {} });
    open('/processes');
    expect(await screen.findByTestId('approve-protection-need')).toBeDisabled();
  });
});

describe('Elsewhere (TEST-REG-04)', () => {
  it('the POA&M names the risk by its number and leaves the decisions to the register', async () => {
    const { poam } = await withRisk();
    open(`/poams/${poam}/edit?tab=items`);
    expect(await screen.findByTestId('poam-register-link')).toHaveTextContent('R-001');
    const row = screen.getByTestId('poam-row');
    for (const id of ['poam-status', 'poam-due', 'poam-owner']) expect(within(row).queryByTestId(id)).toBeNull();
  });

  it('a process whose need has changed since is named at the process, in the register and at the risk', async () => {
    const need = { confidentiality: 'normal', integrity: 'normal', availability: 'normal' } as const;
    const { poam, key } = await withRisk((p, k) => submitRisk(p, k, RATED, { day: TODAY, need }));
    const first = open('/processes');
    const hint = await screen.findByTestId('process-risks-changed');
    expect(hint).toHaveTextContent('1');
    expect(within(hint).getByRole('link')).toHaveAttribute('href', '/risks?changed=1');
    first.unmount();
    const second = open('/risks?changed=1');
    expect(await screen.findByTestId('register-row')).toHaveTextContent('protection need has changed');
    second.unmount();
    open(`/risks/${poam}/${key}`);
    expect(await screen.findByTestId('risk-need-changed')).toHaveTextContent('Availability: normal → high');
    await userEvent.click(screen.getByTestId('risk-again'));
    await userEvent.click(screen.getByTestId('risk-authorized'));
    await confirm();
    await waitFor(() => expect(screen.queryByTestId('risk-need-changed')).toBeNull());
    expect(registerRisks((await poams().get(poam))!.artifact, TODAY)[0]!.need).toMatchObject({ availability: 'high' });
  });

  it('knows the need of an asset too, and none of what is gone', () => {
    const find = needFinder([PROCESS], [asset('A1', { availability: 'hoch', integrity: 'normal' })]);
    expect(find({ kind: 'asset', id: 'A1', name: '' })).toEqual({ availability: 'high', integrity: 'normal' });
    expect(find({ kind: 'process', id: 'u1', name: '' })).toMatchObject({ availability: 'high' });
    expect([find({ kind: 'asset', id: 'gone', name: '' }), find({ kind: 'process', id: 'A1', name: '' })]).toEqual([undefined, undefined]);
  });

  it('says nothing at the process when no risk is concerned', async () => {
    await withRisk((p, k) => submitRisk(p, k, RATED, { day: TODAY, need: { confidentiality: 'normal', integrity: 'normal', availability: 'high' } }));
    open('/processes');
    await screen.findByTestId('approval-protection-need');
    expect(screen.queryByTestId('process-risks-changed')).toBeNull();
  });

  it('the panel counts what somebody has to do in the register', async () => {
    const { poam } = await withRisk();
    const record = (await poams().get(poam))!;
    expect(nextSteps(record, [record], TODAY)).toContainEqual({ id: 'register', count: 1, to: '/risks' });
  });

  it('reminds of an approval that has ended, once; not of one that holds', async () => {
    const shown: string[] = [];
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(title: string) { shown.push(title); } });
    const t = (key: string, params?: object) => `${key} ${JSON.stringify(params ?? {})}`;
    const tell = () => checkNow({ appUpdates: false, overdue: true }, t, TODAY);
    await withRisk(approvedOn('2025-01-01', '2026-01-01'));
    await tell();
    await tell();
    expect(shown.filter((s) => s.startsWith('notify_review'))).toEqual(['notify_review_title {"count":1}']);
    const { artifact } = (await ssps().get(home))!;
    expect(endedContentApprovals(artifact, [PROCESS], TODAY)).toEqual([]);
    const approved = withApproval(artifact, 'protection-need', { by: person('Jonas Berg'), day: TODAY, note: '', href: '', digest: needDigest([PROCESS]) });
    expect(endedContentApprovals(approved, [PROCESS], TODAY)).toEqual([]);
    expect(endedContentApprovals(approved, [{ ...PROCESS, order: 2 }], TODAY)).toHaveLength(1);
  });

  it('the method of the ISMS comes before that of another SSP', async () => {
    const method = { texts: Object.fromEntries(METHOD_TEXTS.map((id) => [id, 'x'])), likelihood: grades(LIKELIHOODS), impact: grades(IMPACTS), levels: Object.fromEntries(RISK_LEVELS.map((id) => [id, id])), matrix: BSI_MATRIX, acceptable: 'low' } as RiskMethod;
    const all = (await ssps().getAll()).map((s) => ({ ...s, artifact: withMethod(s.artifact, method), createdAt: s.uuid === home ? '2027-01-02' : '2027-01-01' }));
    expect(riskHome(all)!.uuid).toBe(home);
  });
});
