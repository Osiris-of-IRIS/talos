/**
 * Assessment Plan pages (ADR-0057, ticket #11a): the assistant plans one SSP group (with subgroups)
 * — only compliant SSPs (gate G9, ADR-0040 §6), a non-compliant one is listed with its badge — and
 * narrows by BSI action word; every plan carries the run keyword. The list filters by run keyword
 * and downloads the whole run as one zip. The editor's table edit marks a row "edited" (manual) and
 * saves it.
 * Covers TEST-AP-04.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests } from '@/data/complianceCheck';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { getDocumentKeywords } from '@/models/documentProps';
import { useAssessmentPlansStore } from '@/features/assessmentPlans/store';
import { AssessmentPlanAssistantPage } from '@/features/assessmentPlans/AssessmentPlanAssistantPage';
import { AssessmentPlansListPage } from '@/features/assessmentPlans/AssessmentPlansListPage';
import { AssessmentPlanEditorPage } from '@/features/assessmentPlans/AssessmentPlanEditorPage';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import * as bulkExport from '@/data/bulkExport';
import { GROUP, seed, storedPlan } from './assessmentFixtures';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  useAssessmentPlansStore.setState({
    items: [],
    loading: false,
    error: null,
    warnings: [],
    selected: new Set(),
  });
  vi.restoreAllMocks();
});

describe('Assessment Plan pages (TEST-AP-04)', () => {
  it('assistant: plans an SSP group with its subgroups, only compliant SSPs, tagged with the run keyword; action words narrow', async () => {
    await act(async () => {
      await seed();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssessmentPlanAssistantPage />
      </MemoryRouter>,
    );
    await user.type(screen.getByTestId('ap-run-title'), 'Audit Q1');
    await user.click(screen.getByTestId('ap-scope-group'));
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Webserver' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByTestId('ap-scope-group-select'), GROUP);

    await waitFor(() => {
      const items = screen.getAllByTestId('ap-preview-item');
      expect(items).toHaveLength(2);
      expect(items.find((i) => i.textContent?.includes('Web 1'))).toHaveAttribute(
        'data-usable',
        'true',
      );
      expect(items.find((i) => i.textContent?.includes('Web 2'))).toHaveTextContent(
        'not OSCAL-compliant',
      );
    });
    expect(
      screen.getAllByTestId('ap-preview-item').find((i) => i.textContent?.includes('Web 1')),
    ).toHaveTextContent('2 control(s)');

    // Narrow to the action word "aktivieren": one control left.
    await user.click(screen.getByText('3. Narrow the controls (optional)'));
    await user.click(
      screen
        .getAllByTestId('ap-filter-action-word')
        .find((c) => (c as HTMLInputElement).value === 'aktivieren')!,
    );
    await waitFor(() =>
      expect(
        screen.getAllByTestId('ap-preview-item').find((i) => i.textContent?.includes('Web 1')),
      ).toHaveTextContent('1 control(s)'),
    );

    await waitFor(() => expect(screen.getByTestId('ap-generate')).toBeEnabled());
    await user.click(screen.getByTestId('ap-generate'));
    await waitFor(() =>
      expect(screen.getByTestId('ap-result')).toHaveTextContent(
        '1 assessment plan(s) created, tagged "Audit Q1"',
      ),
    );
    const plans = await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll();
    expect(plans).toHaveLength(1);
    expect(getDocumentKeywords(plans[0]!.artifact.metadata.props)).toEqual(['Audit Q1']);
    expect(assessmentRowsOf(plans[0]!.artifact).map((r) => r.controlId)).toEqual(['K1']);
  });

  it('list: filters by run keyword and downloads every artifact of the run as one zip', async () => {
    const zip = vi.spyOn(bulkExport, 'downloadArtifactsAsZip').mockImplementation(() => {});
    await act(async () => {
      const { good, other } = await seed();
      await storedPlan('Run A', good.uuid);
      await storedPlan('Run A', other.uuid);
      await storedPlan('Run B', good.uuid);
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AssessmentPlansListPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByTestId('ap-item')).toHaveLength(3));
    await user.selectOptions(screen.getByTestId('ap-run-filter'), 'Run A');
    expect(screen.getAllByTestId('ap-item')).toHaveLength(2);
    await user.click(screen.getByTestId('ap-run-download'));
    await waitFor(() => expect(zip).toHaveBeenCalledTimes(1));
    const [records, filename] = zip.mock.calls[0]!;
    expect(records).toHaveLength(2);
    expect(filename).toBe('assessment-run-run-a.zip');
  });

  it('editor: editing a row marks it "edited" and saves it', async () => {
    let uuid = '';
    await act(async () => {
      const { good } = await seed();
      uuid = (await storedPlan('Run A', good.uuid)).uuid;
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/assessment-plans/${uuid}/edit?tab=controls`]}>
        <Routes>
          <Route path="/assessment-plans/:uuid/edit" element={<AssessmentPlanEditorPage />} />
          <Route path="/assessment-plans/:uuid" element={<p data-testid="saved">saved</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const rows = await screen.findAllByTestId('ap-control-row');
    const k2 = rows.find((r) => r.getAttribute('data-control-id') === 'K2')!;
    expect(within(k2).getByTestId('ap-source')).toHaveTextContent('generated');
    const input = within(k2).getByTestId('ap-objective-input');
    await user.clear(input);
    await user.type(input, 'Rules reviewed yearly');
    await user.click(within(k2).getByTestId('ap-method-interview'));
    expect(within(k2).getByTestId('ap-source')).toHaveTextContent('edited');
    await user.click(screen.getByTestId('save-ap'));
    await screen.findByTestId('saved');
    const saved = (await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').get(uuid))!;
    const row = assessmentRowsOf(saved.artifact).find((r) => r.controlId === 'K2')!;
    expect(row).toMatchObject({
      source: 'manual',
      objective: 'Rules reviewed yearly',
      methods: ['EXAMINE', 'INTERVIEW'],
    });
  });
});
