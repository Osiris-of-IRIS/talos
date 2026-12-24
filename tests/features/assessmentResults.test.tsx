/**
 * Assessment Results pages (ADR-0058, ticket #11b): "Record results" on a plan creates its results
 * and opens their editor; a non-compliant plan gets none (gate G10). "Record results for this run"
 * on the plans list creates results only for the run's plans without any. The editor records an
 * outcome with evidence, link and date and saves it; the list shows the outcome counts and filters
 * by run.
 * Covers TEST-AR-02.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests } from '@/data/complianceCheck';
import { resultRowsOf, resultsPlan } from '@/data/assessmentResultsGeneration';
import { getDocumentKeywords } from '@/models/documentProps';
import { useAssessmentPlansStore } from '@/features/assessmentPlans/store';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { AssessmentPlanDetailPage } from '@/features/assessmentPlans/AssessmentPlanDetailPage';
import { AssessmentPlansListPage } from '@/features/assessmentPlans/AssessmentPlansListPage';
import { AssessmentResultsEditorPage } from '@/features/assessmentResults/AssessmentResultsEditorPage';
import { AssessmentResultsListPage } from '@/features/assessmentResults/AssessmentResultsListPage';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { seed, storedPlan } from './assessmentFixtures';

const resultsRepo = () => ArtifactRepository.forType<AssessmentResults>('assessmentResults');

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  useAssessmentPlansStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  useAssessmentResultsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  vi.restoreAllMocks();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/assessment-plans" element={<AssessmentPlansListPage />} />
        <Route path="/assessment-plans/:uuid" element={<AssessmentPlanDetailPage />} />
        <Route path="/assessment-results" element={<AssessmentResultsListPage />} />
        <Route path="/assessment-results/:uuid/edit" element={<AssessmentResultsEditorPage />} />
        <Route path="/assessment-results/:uuid" element={<p data-testid="ar-saved">saved</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Assessment Results pages (TEST-AR-02)', () => {
  it('"Record results" creates the plan’s results and opens the editor; recording an outcome is saved', async () => {
    let planUuid = '';
    await act(async () => {
      const { good } = await seed();
      planUuid = (await storedPlan('Run A', good.uuid)).uuid;
    });
    const user = userEvent.setup();
    renderAt(`/assessment-plans/${planUuid}`);
    await user.click(await screen.findByTestId('ap-record-results'));

    const rows = await screen.findAllByTestId('ar-row');
    expect(rows.map((r) => r.getAttribute('data-state'))).toEqual(['not-assessed', 'not-assessed']);
    const [created] = await resultsRepo().getAll();
    expect(resultsPlan(created!.artifact, await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll())?.uuid).toBe(planUuid);
    expect(getDocumentKeywords(created!.artifact.metadata.props)).toEqual(['Run A']);

    const k1 = rows.find((r) => r.getAttribute('data-control-id') === 'K1')!;
    expect(within(k1).getByTestId('ar-evidence')).toBeDisabled();
    await user.selectOptions(within(k1).getByTestId('ar-outcome'), 'not-satisfied');
    await user.type(within(k1).getByTestId('ar-evidence'), 'Function is off on two hosts.');
    await user.type(within(k1).getByTestId('ar-evidence-link'), 'https://tickets.example/7');
    // an outcome without a date gets today's; a date input is set as a whole
    expect(within(k1).getByTestId('ar-date')).toHaveValue(new Date().toISOString().slice(0, 10));
    fireEvent.change(within(k1).getByTestId('ar-date'), { target: { value: '2026-12-15' } });
    expect(screen.getAllByTestId('ar-summary')[0]).toHaveTextContent('0 satisfied · ✗ 1 not satisfied · ○ 1 not assessed');
    await user.click(screen.getByTestId('save-ar'));
    await screen.findByTestId('ar-saved');

    const row = resultRowsOf((await resultsRepo().get(created!.uuid))!.artifact).find((r) => r.controlId === 'K1')!;
    expect(row).toMatchObject({ state: 'not-satisfied', evidence: 'Function is off on two hosts.', evidenceHref: 'https://tickets.example/7', date: '2026-12-15' });
  });

  it('a date in the future is not saved, and the row says so (ADR-0060 §3)', async () => {
    let uuid = '';
    await act(async () => {
      const { good } = await seed();
      uuid = (await storedPlan('Run A', good.uuid)).uuid;
    });
    const user = userEvent.setup();
    renderAt(`/assessment-plans/${uuid}`);
    await user.click(await screen.findByTestId('ap-record-results'));
    const row = (await screen.findAllByTestId('ar-row'))[0]!;
    await user.selectOptions(within(row).getByTestId('ar-outcome'), 'satisfied');
    fireEvent.change(within(row).getByTestId('ar-date'), { target: { value: '2999-01-01' } });
    expect(within(row).getByRole('alert')).toHaveTextContent('future');
    expect(within(row).getByTestId('ar-date')).toBeInvalid();
    await user.click(screen.getByTestId('save-ar'));
    expect(screen.queryByTestId('ar-saved')).toBeNull();
    expect((await resultsRepo().getAll())[0]!.artifact.results[0]!.findings).toBeUndefined();
    fireEvent.change(within(row).getByTestId('ar-date'), { target: { value: '2026-12-01' } });
    expect(within(row).queryByRole('alert')).toBeNull();
    await user.click(screen.getByTestId('save-ar'));
    await screen.findByTestId('ar-saved');
  });

  it('a non-compliant plan gets no results (gate G10)', async () => {
    let planUuid = '';
    await act(async () => {
      const { good } = await seed();
      const plan = await storedPlan('Run A', good.uuid);
      const broken: AssessmentPlan = structuredClone(plan.artifact);
      broken.metadata.version = ' 1.0'; // invalid OSCAL string (leading space)
      await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').update(plan.uuid, broken);
      planUuid = plan.uuid;
    });
    const toast = vi.fn();
    const toastModule = await import('@/shared/toast');
    vi.spyOn(toastModule, 'useToast').mockReturnValue({ showToast: toast });
    const user = userEvent.setup();
    renderAt(`/assessment-plans/${planUuid}`);
    await user.click(await screen.findByTestId('ap-record-results'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('not OSCAL-compliant'), 'warning'));
    expect(await resultsRepo().getAll()).toEqual([]);
  });

  it('"Record results for this run" creates results only for the run’s plans without any; the results list filters by run', async () => {
    await act(async () => {
      const { good, other } = await seed();
      const done = await storedPlan('Run A', good.uuid);
      await storedPlan('Run A', other.uuid);
      await storedPlan('Run B', good.uuid);
      // `done` already has results
      const { createAssessmentResults } = await import('@/data/assessmentResultsGeneration');
      const ar = createAssessmentResults({ plan: done, title: 'Earlier' });
      await resultsRepo().create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
    });
    const user = userEvent.setup();
    renderAt('/assessment-plans');
    await waitFor(() => expect(screen.getAllByTestId('ap-item')).toHaveLength(3));
    await user.selectOptions(screen.getByTestId('ap-run-filter'), 'Run A');
    await user.click(screen.getByTestId('ap-run-record-results'));

    // navigates to the results list, which now holds 2 documents of Run A
    await waitFor(() => expect(screen.getAllByTestId('ar-item')).toHaveLength(2));
    expect(screen.getAllByTestId('ar-keyword').map((k) => k.textContent)).toEqual([' Run A', ' Run A']);
    expect(screen.getAllByTestId('ar-summary')[0]).toHaveTextContent('2 not assessed');
    expect(await resultsRepo().getAll()).toHaveLength(2);
  });
});
