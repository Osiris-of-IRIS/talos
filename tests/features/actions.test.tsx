/**
 * Actions follow the audits (ADR-0101): the page of an SSP's actions shows what to close, to open again and to add, and its known gaps;
 * only what is selected is written, into the newest POA&M of the system. There is one POA&M per system: results of a later audit lead
 * to that page. Closing by hand asks for proof, accepting a risk for a person, a reason and an end; never for a MUSS.
 * Decision IDs: ADR-0001, ADR-0101, ADR-0059, ADR-0040. Covers TEST-ACT-03.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createAssessmentResults, withResultRow, type RowState } from '@/data/assessmentResultsGeneration';
import { _resetComplianceForTests, checkRecordCompliance } from '@/data/complianceCheck';
import { poamRowsOf } from '@/data/poamRows';
import { AssessmentResultsDetailPage } from '@/features/assessmentResults/AssessmentResultsDetailPage';
import { AssessmentResultsListPage } from '@/features/assessmentResults/AssessmentResultsListPage';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { ActionsPage } from '@/features/poams/ActionsPage';
import { createPoamsForResults } from '@/features/poams/createPoams';
import { PoamDetailPage } from '@/features/poams/PoamDetailPage';
import { PoamEditorPage } from '@/features/poams/PoamEditorPage';
import { PoamsListPage } from '@/features/poams/PoamsListPage';
import { usePoamsStore } from '@/features/poams/store';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { Catalog } from '@/models/catalog';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { seed, storedPlan } from './assessmentFixtures';

const poams = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');
const results = () => ArtifactRepository.forType<AssessmentResults>('assessmentResults');
const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

async function auditOf(sspUuid: string, day: string, outcomes: Record<string, RowState>): Promise<StoredArtifact<AssessmentResults>> {
  const plan = await storedPlan(`Audit ${day}`, sspUuid);
  let ar = createAssessmentResults({ plan, title: `Results ${day}` });
  for (const [id, state] of Object.entries(outcomes)) ar = withResultRow(ar, id, { state, evidence: `${id} on ${day}`, evidenceHref: '', date: day, title: id });
  return results().create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
}
async function poamOf(record: StoredArtifact<AssessmentResults>) {
  const [plans, all] = await Promise.all([ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll(), ssps().getAll()]);
  return createPoamsForResults([record], { plans, ssps: all, factsOf: () => undefined });
}
const rows = async (i = 0) => poamRowsOf((await poams().getAll())[i]!.artifact, () => undefined).map((r) => `${r.controlId} ${r.state}`).sort();

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/ssps/:uuid/actions" element={<ActionsPage />} />
        <Route path="/assessment-results" element={<AssessmentResultsListPage />} />
        <Route path="/assessment-results/:uuid" element={<AssessmentResultsDetailPage />} />
        <Route path="/poams" element={<PoamsListPage />} />
        <Route path="/poams/:uuid" element={<PoamDetailPage />} />
        <Route path="/poams/:uuid/edit" element={<PoamEditorPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  useAssessmentResultsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  usePoamsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  vi.restoreAllMocks();
});

describe('The actions of a system (TEST-ACT-03)', () => {
  it('closes and adds after the next audit what is selected, in the one POA&M of the system', async () => {
    let ssp = '';
    await act(async () => {
      ssp = (await seed()).good.uuid;
      await poamOf(await auditOf(ssp, '2026-05-01', { K1: 'not-satisfied', K2: 'satisfied' }));
      await auditOf(ssp, '2026-06-01', { K1: 'satisfied', K2: 'not-satisfied' });
    });
    const user = userEvent.setup();
    renderAt(`/ssps/${ssp}/actions`);
    const changes = await screen.findAllByTestId('action-change');
    expect(changes.map((c) => [c.dataset.kind, c.dataset.controlId])).toEqual([['close', 'K1'], ['add', 'K2']]);
    expect(changes[0]).toHaveTextContent('K1 on 2026-06-01');
    await user.click(within(changes[1]!).getByRole('checkbox'));
    await user.click(screen.getByTestId('actions-apply'));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/^\/poams\//));
    expect(await poams().getAll()).toHaveLength(1);
    expect(await rows()).toEqual(['K1 closed']);
    const [poam] = await poams().getAll();
    expect(poam!.artifact.metadata.revisions![0]!.remarks).toContain('1 closed');
    expect(poam!.artifact.metadata.links!.filter((l) => l.rel === 'source')).toHaveLength(2);
    expect((await checkRecordCompliance(poam!)).status).toBe('compliant');
  });

  it('makes the first POA&M from known gaps; those nobody has answered are offered, not selected', async () => {
    let ssp = '';
    await act(async () => {
      ssp = (await seed()).good.uuid;
      const record = (await ssps().get(ssp))!;
      const next = structuredClone(record.artifact);
      next.controlImplementation.implementedRequirements[0]!.byComponents = [
        { uuid: crypto.randomUUID(), componentUuid: next.systemImplementation.components[0]!.uuid, description: 'Starts in May.', implementationStatus: { state: 'planned' } },
      ];
      await ssps().update(ssp, next);
    });
    const user = userEvent.setup();
    renderAt(`/ssps/${ssp}/actions`);
    const gaps = await screen.findAllByTestId('action-gap');
    expect(gaps.map((g) => [g.dataset.controlId, within(g).getByRole<HTMLInputElement>('checkbox').checked])).toEqual([['K1', true]]);
    expect(screen.queryByTestId('action-change')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('actions-unanswered')).getByTestId('control-checklist-count')).toHaveTextContent('0');
    await user.click(screen.getByTestId('actions-apply'));
    await waitFor(async () => expect(await poams().getAll()).toHaveLength(1));
    const [poam] = await poams().getAll();
    expect(await rows()).toEqual(['K1 open']);
    expect(poam!.artifact.poamItems[0]!.description).toContain('Starts in May.');
    expect(poam!.artifact.importSsp).toBeDefined();
    expect((await checkRecordCompliance(poam!)).status).toBe('compliant');
  });

  it('offers nothing from results that are not OSCAL-compliant, and names them', async () => {
    let ssp = '';
    await act(async () => {
      ssp = (await seed()).good.uuid;
      const record = await auditOf(ssp, '2026-05-01', { K1: 'not-satisfied' });
      const broken = structuredClone(record.artifact);
      broken.metadata.version = ' 1.0';
      await results().update(record.uuid, broken);
    });
    renderAt(`/ssps/${ssp}/actions`);
    expect(await screen.findByTestId('actions-blocked')).toHaveTextContent('Results 2026-05-01');
    expect(screen.queryByTestId('action-change')).not.toBeInTheDocument();
  });

  it('leads from later results to that page instead of making a second POA&M, one by one and for a run', async () => {
    let later = '';
    let ssp = '';
    await act(async () => {
      ssp = (await seed()).good.uuid;
      await poamOf(await auditOf(ssp, '2026-05-01', { K1: 'not-satisfied' }));
      const record = await auditOf(ssp, '2026-06-01', { K1: 'not-satisfied', K2: 'not-satisfied' });
      later = record.uuid;
      const outcome = await poamOf(record);
      expect(outcome).toMatchObject({ created: [], existing: [expect.objectContaining({ uuid: later })] });
    });
    const user = userEvent.setup();
    renderAt(`/assessment-results/${later}`);
    await user.click(await screen.findByTestId('ar-update-actions'));
    expect(screen.getByTestId('where')).toHaveTextContent(`/ssps/${ssp}/actions`);
    expect(screen.queryByTestId('ar-create-poam')).not.toBeInTheDocument();
    expect(await poams().getAll()).toHaveLength(1);
  });

  it('says on the list of POA&Ms which systems have something to update', async () => {
    await act(async () => {
      const { good } = await seed();
      await poamOf(await auditOf(good.uuid, '2026-05-01', { K1: 'not-satisfied' }));
      await auditOf(good.uuid, '2026-06-01', { K1: 'satisfied' });
    });
    renderAt('/poams');
    const hint = await screen.findByTestId('actions-waiting');
    expect(hint).toHaveTextContent('Web 1');
    expect(within(hint).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/\/ssps\/.*\/actions/));
  });
});

describe('Decisions in the table (TEST-ACT-03)', () => {
  const open = async () => {
    let uuid = '';
    await act(async () => {
      const { good } = await seed();
      // K1 becomes a MUSS.
      const catalogs = ArtifactRepository.forType<Catalog>('catalog');
      const [catalog] = await catalogs.getAll();
      const next = structuredClone(catalog!.artifact);
      next.controls![0]!.parts![0]!.props!.push({ name: 'modal_verb', value: 'MUSS' });
      await catalogs.update(catalog!.uuid, next);
      uuid = (await poamOf(await auditOf(good.uuid, '2026-05-01', { K1: 'not-satisfied', K2: 'not-satisfied' }))).created[0]!.uuid;
    });
    renderAt(`/poams/${uuid}/edit?tab=items`);
    await waitFor(() => expect(screen.getAllByTestId('poam-row')[0]).toHaveAttribute('data-control-id', 'K1'));
    return userEvent.setup();
  };
  const row = (id: string) => screen.getAllByTestId('poam-row').find((r) => r.dataset.controlId === id)!;

  it('closes only with proof', async () => {
    const user = await open();
    await user.selectOptions(within(row('K1')).getByTestId('poam-status'), 'closed');
    const dialog = await screen.findByTestId('close-action');
    expect(within(dialog).getByTestId('decision-confirm')).toBeDisabled();
    expect(row('K1').dataset.status).toBe('open');
    await user.type(within(dialog).getByTestId('close-proof'), 'Ticket 42');
    await user.click(within(dialog).getByTestId('decision-confirm'));
    expect(row('K1').dataset.status).toBe('closed');
    expect(screen.queryByTestId('close-action')).not.toBeInTheDocument();
  });

  it('accepts a risk with person, reason and end, twelve months ahead at first; not for a MUSS', async () => {
    const user = await open();
    await user.selectOptions(within(row('K1')).getByTestId('poam-status'), 'deviation-approved');
    expect(await screen.findByTestId('accept-refused')).toHaveTextContent('MUSS');
    expect(screen.queryByTestId('decision-confirm')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('modal-close'));
    expect(row('K1').dataset.status).toBe('open');

    await user.selectOptions(within(row('K2')).getByTestId('poam-status'), 'deviation-approved');
    const dialog = await screen.findByTestId('accept-risk');
    const nextYear = String(new Date().getUTCFullYear() + 1);
    expect(within(dialog).getByTestId<HTMLInputElement>('accept-until').value).toContain(nextYear);
    await user.type(within(dialog).getByTestId('accept-by'), 'Erika Mustermann');
    expect(within(dialog).getByTestId('decision-confirm')).toBeDisabled();
    await user.type(within(dialog).getByTestId('accept-reason'), 'Replaced in summer');
    fireEvent.change(within(dialog).getByTestId('accept-until'), { target: { value: '2020-01-01' } });
    expect(within(dialog).getByTestId('decision-confirm')).toBeDisabled();
    fireEvent.change(within(dialog).getByTestId('accept-until'), { target: { value: '2099-01-01' } });
    await user.click(within(dialog).getByTestId('decision-confirm'));
    expect(within(row('K2')).getByTestId('poam-acceptance')).toHaveTextContent(/2099.*Erika Mustermann.*Replaced in summer/);
    expect(screen.getByTestId('poam-summary')).toHaveTextContent('1 accepted');
  });
});
