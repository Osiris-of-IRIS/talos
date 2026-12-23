/**
 * POA&M pages (ADR-0059, ticket #11c): "Create POA&M" on assessment results creates it and opens its
 * editor, items in order (a required control first, though its effort is higher); owner, due date and
 * status are saved. Results that are not compliant get none (gate G11), results without a
 * not-satisfied control get none either. "Create POA&Ms for this run" skips results that already have
 * one; the list shows the counts.
 * Covers TEST-POAM-02.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests } from '@/data/complianceCheck';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { poamRowsOf } from '@/data/poamGeneration';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { usePoamsStore } from '@/features/poams/store';
import { AssessmentResultsDetailPage } from '@/features/assessmentResults/AssessmentResultsDetailPage';
import { AssessmentResultsListPage } from '@/features/assessmentResults/AssessmentResultsListPage';
import { PoamEditorPage } from '@/features/poams/PoamEditorPage';
import { PoamsListPage } from '@/features/poams/PoamsListPage';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { seed, storedPlan } from './assessmentFixtures';

const poamRepo = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

async function storedResults(keyword: string, sspUuid: string, failed: string[]): Promise<StoredArtifact<AssessmentResults>> {
  const plan = await storedPlan(keyword, sspUuid);
  let ar = createAssessmentResults({ plan, title: `Results ${keyword}` });
  for (const id of ['K1', 'K2']) {
    ar = withResultRow(ar, id, { state: failed.includes(id) ? 'not-satisfied' : 'satisfied', evidence: `${id} evidence`, evidenceHref: '', date: '2027-01-15', title: id });
  }
  return ArtifactRepository.forType<AssessmentResults>('assessmentResults').create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  useAssessmentResultsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  usePoamsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
  vi.restoreAllMocks();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/assessment-results" element={<AssessmentResultsListPage />} />
        <Route path="/assessment-results/:uuid" element={<AssessmentResultsDetailPage />} />
        <Route path="/poams" element={<PoamsListPage />} />
        <Route path="/poams/:uuid/edit" element={<PoamEditorPage />} />
        <Route path="/poams/:uuid" element={<p data-testid="poam-saved">saved</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('POA&M pages (TEST-POAM-02)', () => {
  it('"Create POA&M" opens the editor with items in order; owner, due date and status are saved', async () => {
    let resultsUuid = '';
    await act(async () => {
      const { good } = await seed();
      resultsUuid = (await storedResults('Run A', good.uuid, ['K1', 'K2'])).uuid;
    });
    const user = userEvent.setup();
    renderAt(`/assessment-results/${resultsUuid}`);
    await waitFor(() => expect(screen.getByTestId('ar-create-poam')).toBeEnabled());
    await user.click(screen.getByTestId('ar-create-poam'));

    const rows = await screen.findAllByTestId('poam-row');
    // K2 has effort 0 but requires K1 (effort 5): K1 first
    expect(rows.map((r) => r.getAttribute('data-control-id'))).toEqual(['K1', 'K2']);
    expect(within(rows[1]!).getByTestId('poam-prerequisites')).toBeInTheDocument();
    expect(rows.map((r) => within(r).getByTestId('poam-effort').textContent)).toEqual(['5', '0']);

    const k1 = rows[0]!;
    await user.type(within(k1).getByTestId('poam-owner'), 'Erika Mustermann');
    fireEvent.change(within(k1).getByTestId('poam-due'), { target: { value: '2027-03-31' } });
    await user.selectOptions(within(k1).getByTestId('poam-status'), 'remediating');
    await user.click(screen.getByTestId('save-poam'));
    await screen.findByTestId('poam-saved');

    const [stored] = await poamRepo().getAll();
    const saved = poamRowsOf(stored!.artifact, () => undefined).find((r) => r.controlId === 'K1')!;
    expect(saved).toMatchObject({ owner: 'Erika Mustermann', due: '2027-03-31', status: 'remediating' });
  });

  it('gives no POA&M to non-compliant results (gate G11) or to results with nothing not satisfied', async () => {
    let broken = '';
    let allGood = '';
    await act(async () => {
      const { good } = await seed();
      const r = await storedResults('Run A', good.uuid, ['K1']);
      const b = structuredClone(r.artifact);
      b.metadata.version = ' 1.0'; // invalid OSCAL string
      await ArtifactRepository.forType<AssessmentResults>('assessmentResults').update(r.uuid, b);
      broken = r.uuid;
      allGood = (await storedResults('Run B', good.uuid, [])).uuid;
    });
    const toast = vi.fn();
    const toastModule = await import('@/shared/toast');
    vi.spyOn(toastModule, 'useToast').mockReturnValue({ showToast: toast });
    const user = userEvent.setup();
    const { unmount } = renderAt(`/assessment-results/${broken}`);
    await waitFor(() => expect(screen.getByTestId('ar-create-poam')).toBeEnabled());
    await user.click(screen.getByTestId('ar-create-poam'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('1 are not OSCAL-compliant'), 'warning'));
    unmount();
    renderAt(`/assessment-results/${allGood}`);
    await waitFor(() => expect(screen.getByTestId('ar-create-poam')).toBeEnabled());
    await user.click(screen.getByTestId('ar-create-poam'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('1 had no unsatisfied control'), 'warning'));
    expect(await poamRepo().getAll()).toEqual([]);
  });

  it('"Create POA&Ms for this run" skips results that already have one; the list shows the counts', async () => {
    await act(async () => {
      const { good, other } = await seed();
      await storedResults('Run A', good.uuid, ['K1']);
      await storedResults('Run A', other.uuid, ['K1', 'K2']);
    });
    const user = userEvent.setup();
    renderAt('/assessment-results');
    await waitFor(() => expect(screen.getAllByTestId('ar-item')).toHaveLength(2));
    await user.selectOptions(screen.getByTestId('ar-run-filter'), 'Run A');
    await waitFor(() => expect(screen.getByTestId('ar-run-create-poams')).toBeEnabled());
    await user.click(screen.getByTestId('ar-run-create-poams'));
    await waitFor(() => expect(screen.getAllByTestId('poam-item')).toHaveLength(2));
    expect(screen.getAllByTestId('poam-summary').map((s) => s.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('1 open'), expect.stringContaining('2 open')]),
    );
    expect(screen.getAllByTestId('poam-item').map((i) => i.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('POA&M — Web 1'), expect.stringContaining('POA&M — Mail')]),
    );
    // a second run creates nothing new
    renderAt('/assessment-results');
    await user.selectOptions((await screen.findAllByTestId('ar-run-filter')).at(-1)!, 'Run A');
    await user.click((await screen.findAllByTestId('ar-run-create-poams')).at(-1)!);
    await waitFor(async () => expect(await poamRepo().getAll()).toHaveLength(2));
  });
});
