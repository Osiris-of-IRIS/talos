/**
 * The page where the risks of unmet controls are classified, analysed and approved (ADR-0103): several SOLLTE at once as not yet met, one
 * that will not be met with its analysis, the management approves or sends back, a MUSS is only named. The table and the pages of POA&M
 * and SSP say what waits. Decision IDs: ADR-0001, ADR-0103, ADR-0101. Covers TEST-RISK-03.
 */
import { ClassifyForm } from '@/features/poams/RiskDialogs';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests, checkRecordCompliance } from '@/data/complianceCheck';
import { newPoam } from '@/data/poamGeneration';
import { addItems } from '@/data/poamGeneration';
import { savePeople } from '@/data/peopleStore';
import { acceptRisk } from '@/data/poamDecisions';
import { PoamDetailPage } from '@/features/poams/PoamDetailPage';
import { PoamEditorPage } from '@/features/poams/PoamEditorPage';
import { RisksPage } from '@/features/poams/RisksPage';
import { usePoamsStore } from '@/features/poams/store';
import { monthsBefore } from '@/models/day';
import type { Catalog } from '@/models/catalog';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { seed } from './assessmentFixtures';

const poams = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
const catalogs = () => ArtifactRepository.forType<Catalog>('catalog');
const TODAY = new Date().toISOString().slice(0, 10);
const SOON = monthsBefore(TODAY, -3);

/** K1 and K2 with these modal verbs, and an open action for each. */
async function plan(verbs: Record<string, string>, change = (poam: PlanOfActionAndMilestones) => poam): Promise<string> {
  const { good } = await seed();
  const [catalog] = await catalogs().getAll();
  const next = structuredClone(catalog!.artifact);
  for (const control of next.controls!) {
    control.props = [...(control.props ?? []), { name: 'threats', value: 'G 0.18' }];
    control.parts![0]!.props = [{ name: 'modal_verb', value: verbs[control.id]! }];
  }
  await catalogs().update(catalog!.uuid, next);
  const poam = change(newPoam({ title: 'Plan', sspUuid: good.uuid, sspTitle: 'Web 1' }, (p) => void addItems(p, Object.keys(verbs).map((controlId) => ({ controlId, title: `${controlId} fails`, description: 'x' })))));
  await poams().create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: poam });
  await savePeople({ roles: [], people: [{ uuid: crypto.randomUUID(), name: 'Jonas Berg', roleIds: ['authorizing-official'] }, { uuid: crypto.randomUUID(), name: 'Nora Feldkamp', roleIds: ['risk-owner'] }] });
  return poam.uuid;
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/poams/:uuid" element={<PoamDetailPage />} />
        <Route path="/poams/:uuid/edit" element={<PoamEditorPage />} />
        <Route path="/poams/:uuid/risks" element={<RisksPage />} />
      </Routes>
    </MemoryRouter>,
  );
const open = async (verbs: Record<string, string>, change?: (poam: PlanOfActionAndMilestones) => PlanOfActionAndMilestones, page = 'risks') => {
  let uuid = '';
  await act(async () => {
    uuid = await plan(verbs, change);
  });
  renderAt(`/poams/${uuid}${page && `/${page}`}`);
  return uuid;
};
const confirm = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByTestId('decision-confirm'));
const stepsOf = () => screen.queryAllByTestId('risk-case').map((c) => `${c.dataset.controlId} ${c.dataset.step}`);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  usePoamsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
});

describe('Risks and approvals (TEST-RISK-03)', () => {
  it('classifies several as not yet met and has them approved together, by the one person who is the management', async () => {
    const user = userEvent.setup();
    const uuid = await open({ K1: 'SOLLTE', K2: 'SOLLTE' });
    const list = await screen.findByTestId('risks-classify');
    for (const box of within(list).getAllByRole('checkbox').filter((b) => b.closest('[data-testid="risks-unclassified"], li'))) if (!(box as HTMLInputElement).checked) await user.click(box);
    await user.click(screen.getByTestId('risks-temporary'));
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await user.type(screen.getByTestId('risk-reason'), 'New tool in spring');
    await user.type(screen.getByTestId('risk-due'), SOON);
    await confirm(user);
    await waitFor(() => expect(stepsOf()).toEqual(['K1 decide', 'K2 decide']));
    expect(screen.getAllByTestId('risk-case')[0]).toHaveTextContent('New tool in spring');
    await user.click(screen.getByTestId('risks-select-all'));
    await user.click(screen.getByTestId('risks-approve'));
    expect(screen.getByTestId('approve-by')).toHaveValue('Jonas Berg');
    expect(screen.queryByTestId('approve-until')).not.toBeInTheDocument();
    await confirm(user);
    await waitFor(() => expect(stepsOf()).toEqual(['K1 approved', 'K2 approved']));
    expect(screen.getAllByTestId('risk-approval')[0]).toHaveTextContent(`approved by Jonas Berg until ${SOON}`);
    expect(screen.getAllByTestId('risk-approval')[0]).toHaveTextContent('no proof linked');
    const record = (await poams().get(uuid))!;
    expect(record.artifact.metadata.revisions!.map((r) => r.remarks)).toEqual(expect.arrayContaining([expect.stringContaining('2 approved by the management')]));
    expect((await checkRecordCompliance(record)).status).toBe('compliant');
  });

  it('analyses what will not be met; the management sees level and analysis, sends it back, then approves with proof', async () => {
    const user = userEvent.setup();
    await open({ K1: 'SOLLTE' });
    const list = await screen.findByTestId('risks-classify');
    await user.click(within(list).getAllByRole('checkbox').at(-1)!);
    await user.click(screen.getByTestId('risks-permanent'));
    await user.type(screen.getByTestId('risk-reason'), 'The machine cannot do it');
    await confirm(user);
    await user.click(await screen.findByTestId('risk-analyse'));
    expect(screen.getByTestId('risk-threats')).toHaveTextContent('G 0.18');
    expect(screen.getByTestId('risk-owner')).toHaveValue('Nora Feldkamp');
    await user.type(screen.getByTestId('risk-description'), 'Somebody takes it over');
    await user.selectOptions(screen.getByTestId('risk-likelihood'), 'medium');
    await user.selectOptions(screen.getByTestId('risk-impact'), 'existential');
    expect(screen.getByTestId('risk-level')).toHaveTextContent('Risk: high');
    await user.selectOptions(screen.getByTestId('risk-treatment'), 'mitigate');
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await user.type(screen.getByTestId('risk-measures'), 'Own network');
    // Why it is that bad, and what remains after the measures (BSI 300-1, annex 3, 19 and 30; ADR-0114).
    expect(screen.getByTestId('risk-missing')).toHaveTextContent('the goals, why the impact is that high, what remains afterwards, the authorization of the measures');
    await user.click(screen.getByTestId('risk-goal-integrity'));
    await user.type(screen.getByTestId('risk-impact-reason'), 'It runs the plant');
    await user.selectOptions(screen.getByTestId('risk-residual-likelihood'), 'rare');
    await user.selectOptions(screen.getByTestId('risk-residual-impact'), 'existential');
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await user.click(screen.getByTestId('risk-authorized'));
    await confirm(user);
    expect(await screen.findByTestId('risk-analysis')).toHaveTextContent('Risk: high');
    await user.click(screen.getByTestId('risk-return'));
    await user.type(screen.getByTestId('return-reason'), 'Say what it costs');
    await confirm(user);
    await waitFor(() => expect(stepsOf()).toEqual(['K1 analyse']));
    expect(screen.getByTestId('risk-case')).toHaveTextContent('Sent back by Jonas Berg: Say what it costs');
    await user.click(screen.getByTestId('risk-analyse'));
    expect(screen.getByTestId('risk-description')).toHaveValue('Somebody takes it over');
    expect(screen.getByTestId('risk-impact-reason')).toHaveValue('It runs the plant');
    await user.click(screen.getByTestId('risk-authorized'));
    await confirm(user);
    await user.click(await screen.findByTestId('risk-approve'));
    await user.type(screen.getByTestId('approve-href'), 'https://example.org/decision');
    await confirm(user);
    await waitFor(() => expect(stepsOf()).toEqual(['K1 approved']));
    expect(within(screen.getByTestId('risk-approval')).getByRole('link')).toHaveAttribute('href', 'https://example.org/decision');
  });

  it('only names a MUSS, and opens it again when it was accepted as a SOLLTE', async () => {
    const user = userEvent.setup();
    const uuid = await open({ K1: 'MUSS', K2: 'MUSS' }, (poam) =>
      acceptRisk(poam, 'K1', { by: { uuid: crypto.randomUUID(), type: 'person', name: 'Nora Feldkamp' }, reason: 'r', until: SOON, day: TODAY }));
    expect(await screen.findByTestId('risks-inform')).toBeInTheDocument();
    expect(stepsOf()).toEqual(['K1 inform', 'K2 inform']);
    await user.click(screen.getByTestId('risk-reopen'));
    await waitFor(() => expect(screen.queryByTestId('risk-reopen')).not.toBeInTheDocument());
    expect((await poams().get(uuid))!.artifact.risks![0]!.status).toBe('open');
  });

  it('keeps a risk that was accepted without the management, and says what is missing', async () => {
    await open({ K1: 'SOLLTE' }, (poam) => acceptRisk(poam, 'K1', { by: { uuid: crypto.randomUUID(), type: 'person', name: 'Nora Feldkamp' }, reason: 'r', until: SOON, day: TODAY }));
    expect(await screen.findByTestId('risks-analyse')).toHaveTextContent(`Nora Feldkamp accepted the risk until ${SOON}. The approval of the management is missing.`);
  });

  it('the POA&M says where each risk stands, and leads there', async () => {
    const user = userEvent.setup();
    const uuid = await open({ K1: 'MUSS', K2: 'SOLLTE' }, undefined, '');
    expect(within(await screen.findByTestId('risk-notice')).getByRole('link')).toHaveAttribute('href', `/poams/${uuid}/risks`);
    await user.click(screen.getByTestId('tab-items'));
    const steps = await screen.findAllByTestId('poam-risk-step');
    expect(steps.map((s) => s.dataset.step)).toEqual(['classify']);
  });

  it('the editor leaves accepting and submitting a SOLLTE to that page', async () => {
    const user = userEvent.setup();
    const uuid = await open({ K1: 'SOLLTE' }, undefined, 'edit?tab=items');
    for (const status of ['deviation-approved', 'deviation-requested']) {
      await screen.findByTestId('poam-risk-step');
      await user.selectOptions(screen.getByTestId('poam-status'), status);
      const refused = await screen.findByTestId('accept-refused');
      expect(within(refused).getByRole('link')).toHaveAttribute('href', `/poams/${uuid}/risks`);
      await user.click(screen.getByTestId('modal-close'));
      expect(screen.getByTestId('poam-status')).toHaveValue('open');
    }
  });

  it('says when there is no such POA&M', async () => {
    renderAt('/poams/none/risks');
    expect(await screen.findByTestId('poam-not-found')).toBeInTheDocument();
  });
});

it('changing a single one starts with its day; several say what happens to days there are', () => {
  const show = (keys: string[], due?: string) => render(<ClassifyForm keys={keys} kind="temporary" reason="r" due={due} onDone={() => {}} onCancel={() => {}} />);
  const one = show(['a'], SOON);
  expect(screen.getByTestId('risk-due')).toHaveValue(SOON);
  expect(screen.getByTestId('risk-due')).not.toHaveAccessibleDescription();
  one.unmount();
  const past = show(['a'], '2020-01-01');
  expect(screen.getByTestId('risk-due')).toHaveValue('');
  past.unmount();
  show(['a', 'b']);
  expect(screen.getByTestId('risk-due')).toHaveAccessibleDescription(/stays/);
});
