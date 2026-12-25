/**
 * Plan editor (ADR-0068 §3): add controls of the SSP back; the Tasks and Terms tabs; the read page
 * shows both. Decision IDs: ADR-0001, ADR-0068, ADR-0047. Covers TEST-AP-09.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { withoutRow } from '@/data/assessmentPlanGeneration';
import { AssessmentPlanDetailPage } from '@/features/assessmentPlans/AssessmentPlanDetailPage';
import { AssessmentPlanEditorPage } from '@/features/assessmentPlans/AssessmentPlanEditorPage';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { SystemSecurityPlan } from '@/models/ssp';
import { seed, storedPlan } from './assessmentFixtures';

const plans = () => ArtifactRepository.forType<AssessmentPlan>('assessmentPlan');
let plan: AssessmentPlan;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await act(async () => {
    plan = (await storedPlan('Run', (await seed()).good.uuid)).artifact;
  });
});

function open() {
  render(
    <MemoryRouter initialEntries={[`/assessment-plans/${plan.uuid}/edit`]}>
      <Routes>
        <Route path="/assessment-plans/:uuid/edit" element={<AssessmentPlanEditorPage />} />
        <Route path="/assessment-plans/:uuid" element={<AssessmentPlanDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function save(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('save-ap'));
  await screen.findByTestId('ap-detail');
  return (await plans().get(plan.uuid))!.artifact;
}

describe('controls', () => {
  it('a removed control can be added again', async () => {
    await plans().update(plan.uuid, withoutRow(plan, 'K1'));
    const user = open();
    await user.click(await screen.findByTestId('tab-controls'));
    await user.click(await screen.findByTestId('ap-add-controls'));
    await user.click(within(screen.getByTestId('ap-addable-controls')).getByTestId('control-checklist-checkbox'));
    await user.click(screen.getByTestId('ap-add-controls-submit'));
    expect(screen.getAllByTestId('ap-control-row').map((r) => r.dataset.controlId)).toEqual(['K2', 'K1']);
    expect(screen.queryByTestId('ap-add-controls')).not.toBeInTheDocument(); // nothing left to add
    expect((await save(user)).reviewedControls.controlSelections[0]!.includeControls).toHaveLength(2);
  });
});

describe('tasks', () => {
  it('two tasks, one waiting for the other, with a date and a role; shown on the read page', async () => {
    const user = open();
    await user.click(await screen.findByTestId('tab-tasks'));
    await user.click(screen.getByTestId('ap-task-add'));
    await user.click(screen.getByTestId('ap-task-add'));
    const [first, second] = screen.getAllByTestId('ap-task') as [HTMLElement, HTMLElement];
    const title = within(first).getByTestId('ap-task-title');
    await user.clear(title);
    await user.type(title, 'Kick-off');
    await user.selectOptions(within(first).getByTestId('ap-task-type'), 'milestone');
    await user.selectOptions(within(first).getByTestId('ap-task-timing'), 'on-date');
    // Half an entry is no timing yet, but the choice stays.
    expect(within(first).getByTestId('ap-task-timing')).toHaveValue('on-date');
    await user.type(within(first).getByTestId('ap-task-date'), '2027-02-01');
    await user.selectOptions(within(first).getByTestId('ap-task-responsible-role'), 'asset-owner');
    await user.click(within(first).getByTestId('ap-task-responsible-add'));
    await user.click(within(second).getByRole('checkbox', { name: 'Kick-off' }));
    // the first cannot wait for the second any more
    expect(within(first).queryByTestId('ap-task-dependency')).not.toBeInTheDocument();

    const saved = await save(user);
    expect(saved.tasks).toMatchObject([
      { title: 'Kick-off', type: 'milestone', timing: { onDate: { date: '2027-02-01T00:00:00Z' } }, responsibleRoles: [{ roleId: 'asset-owner' }] },
      { type: 'action', dependencies: [{ taskUuid: saved.tasks![0]!.uuid }] },
    ]);
    await user.click(screen.getByTestId('tab-tasks'));
    const shown = screen.getAllByTestId('ap-task-view');
    expect(shown[0]).toHaveTextContent(/Kick-off.*Milestone.*Asset owner/);
    expect(shown[1]).toHaveTextContent(/After:.*Kick-off/);
  });

  it('a task can be removed', async () => {
    const user = open();
    await user.click(await screen.findByTestId('tab-tasks'));
    await user.click(screen.getByTestId('ap-task-add'));
    await user.click(screen.getByTestId('ap-task-remove'));
    expect(screen.queryByTestId('ap-task')).not.toBeInTheDocument();
    expect(await save(user)).not.toHaveProperty('tasks');
  });
});

describe('subjects of a task (ADR-0068 §3)', () => {
  const ITEM = '77777777-0000-4000-8000-0000000000d1';
  const GONE = '77777777-0000-4000-8000-0000000000d2';
  const only = (uuid: string) => ({ type: 'inventory-item', includeSubjects: [{ subjectUuid: uuid, type: 'inventory-item' }] });

  beforeEach(async () => {
    const ssps = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const ssp = (await ssps.getAll()).find((r) => r.artifact.metadata.title === 'Web 1')!.artifact;
    ssp.systemImplementation.inventoryItems = [{ uuid: ITEM, description: 'Web server', props: [{ name: 'asset-id', value: 'S009' }] }];
    await ssps.update(ssp.uuid, ssp);
  });

  it('a task names single inventory items or all components; the read page shows their names', async () => {
    const user = open();
    await user.click(await screen.findByTestId('tab-tasks'));
    await user.click(screen.getByTestId('ap-task-add'));
    expect(screen.getByTestId('ap-task')).toHaveTextContent('everything in the plan');
    await user.click(await screen.findByRole('checkbox', { name: 'Web server (S009)' }));
    await user.click(screen.getByTestId('ap-task-all-component'));
    // "all" makes the single ones pointless
    expect(screen.queryByRole('checkbox', { name: 'This system' })).not.toBeInTheDocument();
    const saved = await save(user);
    expect(saved.tasks![0]!.subjects).toEqual([only(ITEM), { type: 'component', includeAll: {} }]);
    expect(saved.assessmentSubjects).toEqual([{ type: 'component', includeAll: {} }, only(ITEM)]); // now in the plan's scope
    await user.click(screen.getByTestId('tab-tasks'));
    await waitFor(() => expect(screen.getByTestId('ap-task-view')).toHaveTextContent(/Looks at:.*all components.*Web server \(S009\)/i));
    await user.click(screen.getByTestId('tab-subjects'));
    expect(screen.getByTestId('ap-subjects')).toHaveTextContent('Web server (S009)');
  });

  it('a subject the SSP no longer has is marked and can be removed', async () => {
    await plans().update(plan.uuid, {
      ...plan,
      assessmentSubjects: [only(GONE)],
      tasks: [{ uuid: crypto.randomUUID(), type: 'action', title: 'Look', subjects: [only(GONE)] }],
    });
    const user = open();
    await user.click(await screen.findByTestId('tab-tasks'));
    const gone = await screen.findByTestId('ap-subject-missing');
    expect(gone).toHaveTextContent('no longer in the SSP');
    await user.click(within(gone).getByRole('checkbox'));
    expect(screen.queryByTestId('ap-subject-missing')).not.toBeInTheDocument();
    expect((await save(user)).tasks![0]).not.toHaveProperty('subjects');
    // The plan's own list still names it: marked on the read page.
    await user.click(screen.getByTestId('tab-subjects'));
    expect(await screen.findByTestId('ap-subject-missing')).toBeInTheDocument();
  });
});

describe('terms', () => {
  it('a term is added, saved and shown', async () => {
    const user = open();
    await user.click(await screen.findByTestId('tab-terms'));
    await user.click(screen.getByTestId('ap-term-add'));
    await user.selectOptions(screen.getByTestId('ap-term-name'), 'assumptions');
    await user.type(screen.getByTestId('ap-term-text-textarea'), 'Access is granted.');
    expect((await save(user)).termsAndConditions!.parts).toMatchObject([{ name: 'assumptions', prose: 'Access is granted.' }]);
    await user.click(screen.getByTestId('tab-terms'));
    await waitFor(() => expect(screen.getByTestId('ap-term-view')).toHaveTextContent(/Assumptions.*Access is granted\./));
  });
});
