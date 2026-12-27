/**
 * From an assessment plan to an automated audit (ADR-0104): the page says what is missing and gives the instruction to copy; a proposal shows
 * the planned and the used methods and what could not be checked; the results keep the reason. Decision IDs: ADR-0001, ADR-0104. Covers TEST-AUDIT-03.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { AssessmentPlanDetailPage } from '@/features/assessmentPlans/AssessmentPlanDetailPage';
import { AssessmentResultsDetailPage } from '@/features/assessmentResults/AssessmentResultsDetailPage';
import { useAssetsStore } from '@/features/assets/store';
import { accept } from '@/features/automation/accept';
import { runOperation } from '@/features/automation/operations';
import { Proposals } from '@/features/automation/Proposals';
import { confirmRecipient } from '@/features/automation/chat/store';
import { refreshAutomation, useAutomation } from '@/features/automation/store';
import type { AssessmentPlan } from '@/models/assessmentPlan';

const ALL = { all: true, ssps: [] };
const plan = async () => (await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll()).find((p) => p.artifact.metadata.title.includes('Domänen-Controller'))!;
const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/assessment-plans/:uuid" element={<AssessmentPlanDetailPage />} />
        <Route path="/assessment-results/:uuid" element={<AssessmentResultsDetailPage />} />
        <Route path="/proposals" element={<Proposals />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  useAutomation.setState({ connected: false });
  await useAssetsStore.getState().loadExample('merge');
});

describe('the way to an audit (TEST-AUDIT-03)', () => {
  it('says what is missing, and gives command and instruction for this plan', async () => {
    const user = userEvent.setup();
    const { uuid } = await plan();
    show(`/assessment-plans/${uuid}`);
    await user.click(await screen.findByTestId('artifact-more-toggle'));
    await user.click(screen.getByTestId('audit-open'));
    expect(screen.getByTestId('audit-not-connected')).toBeInTheDocument();
    expect(screen.getByTestId('audit-not-shared')).toBeInTheDocument();
    expect(screen.getByTestId('audit-command')).toHaveTextContent(`/mcp__talos__audit ${uuid}`);
    const text = (screen.getByTestId('audit-prompt') as HTMLTextAreaElement).value;
    expect(text).toContain(`"${uuid}"`);
    expect(text).toMatch(/Only read/);
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByTestId('audit-copy'));
    expect(writeText).toHaveBeenCalledWith(text);
    expect(await screen.findByRole('status')).toHaveTextContent('Copied');
    writeText.mockRejectedValue(new Error('denied'));
    await user.click(screen.getByTestId('audit-copy'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Select the text'));
  });

  it('says nothing is missing when it is connected and shared', async () => {
    useAutomation.setState({ connected: true, sharing: ALL });
    show(`/assessment-plans/${(await plan()).uuid}`);
    await userEvent.click(await screen.findByTestId('artifact-more-toggle'));
    await userEvent.click(screen.getByTestId('audit-open'));
    expect(screen.queryByTestId('audit-not-connected')).not.toBeInTheDocument();
    expect(screen.queryByTestId('audit-not-shared')).not.toBeInTheDocument();
    // Connected for models on this computer only: the audit would be refused (ADR-0116 §4).
    expect(within(screen.getByTestId('audit-no-programs')).getByRole('link')).toHaveAttribute('href', '/settings?tab=automation&section=connect');
    act(() => confirmRecipient('programs'));
    expect(screen.queryByTestId('audit-no-programs')).not.toBeInTheDocument();
  });

  it('says that a connected companion is too old for it', async () => {
    useAutomation.setState({ connected: true, sharing: ALL, companion: { version: '1.0.1', seen: '2026-12-24T10:00:00Z' } });
    show(`/assessment-plans/${(await plan()).uuid}`);
    await userEvent.click(await screen.findByTestId('artifact-more-toggle'));
    await userEvent.click(screen.getByTestId('audit-open'));
    const note = screen.getByTestId('audit-outdated');
    expect(note).toHaveTextContent('1.0.1');
    expect(within(note).getByRole('link')).toHaveAttribute('href', '/settings?tab=automation&section=connect');
    act(() => useAutomation.setState({ companion: { version: __COMPANION_VERSION__, seen: '2026-12-24T10:00:00Z' } }));
    expect(screen.queryByTestId('audit-outdated')).not.toBeInTheDocument();
  });

  it('a proposal shows methods and what could not be checked; the results keep the reason', async () => {
    const { artifact } = await plan();
    const { controlId } = assessmentRowsOf(artifact)[0]!;
    const { assessment } = (await runOperation('propose_results', { plan: 'S001', tool: 'Claude', results: [{ control: controlId, state: 'not-checked', evidence: 'No <b>access</b>' }] }, 'c', ALL)) as { assessment: string };
    const { unmount } = show('/proposals');
    const row = await screen.findByTestId('automation-proposal');
    expect(within(row).getByTestId('automation-outcome')).toHaveTextContent('could not be checked');
    expect(within(row).getByTestId('automation-methods')).toHaveTextContent(/Planned: .+ Used: unknown/i);
    expect(row).toHaveTextContent('No <b>access</b>');
    await accept([useAutomation.getState().proposals[0]!.id]);
    unmount();
    show(`/assessment-results/${assessment}?tab=results`);
    const reason = await screen.findByTestId('ar-not-checked');
    expect(reason).toHaveTextContent('No <b>access</b>');
    expect(reason.closest('[data-testid="ar-row"]')).toHaveAttribute('data-state', 'not-assessed');
  });
});
