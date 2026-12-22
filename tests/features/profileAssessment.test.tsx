/**
 * Own assessment information in a profile (ADR-0068 §2) with the fields shared by plans, profiles and
 * results (§1): the Modify tab shows per control what a plan would use and where it comes from; an
 * edit makes it the profile's own and survives saving; "Use the source's again" drops it; the read
 * page shows it without fields. A new plan takes it, instruction and objects included.
 * Decision IDs: ADR-0001, ADR-0068, ADR-0057, ADR-0047. Covers TEST-AP-07.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import { AssessmentControlsTable } from '@/features/assessmentPlans/AssessmentControlsTable';
import { assessmentRowsOf, withRowParts } from '@/data/assessmentPlanGeneration';
import { methodEntries } from '@/models/assessmentParts';
import { methodPart } from '@/models/assessmentObjectives';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { Profile } from '@/models/profile';
import { seed, storedPlan } from './assessmentFixtures';

const profiles = () => ArtifactRepository.forType<Profile>('profile');

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

async function openControl(path: string) {
  const user = userEvent.setup();
  const view = render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
          <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
  await user.click(await screen.findByTestId('tab-modify'));
  await user.click((await screen.findAllByTestId('modify-control-toggle'))[0]!);
  return { user, block: await screen.findByTestId('modify-assessment'), view };
}

describe('profile › Modify › Assessment', () => {
  it('shows the generated information, takes an edit as the profile’s own, and hands it to a new plan', async () => {
    const s = await act(() => seed());
    const profile = (await profiles().getAll())[0]!;
    const { user, block, view } = await openControl(`/profiles/${profile.uuid}/edit?tab=modify`);
    expect(within(block).getByTestId('ap-source')).toHaveTextContent('generated');
    expect(within(block).queryByTestId('modify-assessment-reset')).not.toBeInTheDocument();

    const objective = within(block).getByTestId('ap-objective-input');
    await user.clear(objective);
    await user.type(objective, 'Mine');
    expect(within(block).getByTestId('ap-source')).toHaveTextContent('this profile');
    await user.click(within(block).getByTestId('ap-method-interview'));
    await user.click(within(block).getAllByTestId('ap-method-details')[0]!);
    await user.type(within(block).getAllByTestId('ap-instruction-textarea')[0]!, 'Ask');
    await user.type(within(block).getAllByTestId('ap-objects-textarea')[0]!, 'Admins');
    await user.click(screen.getByTestId('save-profile'));
    await waitFor(async () => expect(JSON.stringify((await profiles().get(profile.uuid))!.artifact.modify)).toContain('Admins'));
    view.unmount();

    const row = assessmentRowsOf((await storedPlan('Run', s.good.uuid)).artifact)[0]!;
    expect([row.source, row.objective]).toEqual(['profile', 'Mine']);
    expect(methodEntries(row.parts)[0]).toMatchObject({ instruction: 'Ask', objects: 'Admins' });
  });

  it('the source’s information can be used again', async () => {
    await act(() => seed());
    const { user, block } = await openControl(`/profiles/${(await profiles().getAll())[0]!.uuid}/edit?tab=modify`);
    await user.type(within(block).getByTestId('ap-objective-input'), '!');
    await user.click(within(block).getByTestId('modify-assessment-reset'));
    expect(within(block).getByTestId('ap-source')).toHaveTextContent('generated');
  });

  it('the read page has no fields', async () => {
    await act(() => seed());
    const { block } = await openControl(`/profiles/${(await profiles().getAll())[0]!.uuid}?tab=modify`);
    expect(within(block).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(block).getByTestId('ap-methods')).toBeInTheDocument();
  });
});

describe('the same fields in the plan table', () => {
  const row = {
    controlId: 'K1',
    objective: 'O',
    methods: ['EXAMINE'],
    source: 'catalog' as const,
    objectiveIds: [],
    parts: [{ name: 'assessment-objective', prose: 'O' }, { ...methodPart('m', 'EXAMINE'), prose: 'Compare.', parts: [{ name: 'assessment-objects', prose: 'Policy' }] }],
  };

  it('read-only: instruction and objects are shown under their method', () => {
    render(<AssessmentControlsTable rows={[row]} index={null} />);
    expect(screen.getByTestId('ap-methods')).toHaveTextContent(/Examine.*How: *Compare\..*What: *Policy/);
  });

  it('an edit draws only its own row again: every other row keeps its parts', () => {
    const ids = ['K1', 'K2'];
    const plan = {
      reviewedControls: { controlSelections: [{ includeControls: ids.map((controlId) => ({ controlId })) }] },
      localDefinitions: { objectivesAndMethods: ids.map((controlId) => ({ controlId, parts: row.parts })) },
    } as unknown as AssessmentPlan;
    const after = assessmentRowsOf(withRowParts(plan, 'K1', []));
    expect(after[0]!.parts).toEqual([]);
    expect(after[1]!.parts).toBe(assessmentRowsOf(plan)[1]!.parts);
  });

  it('editing the objective keeps instruction and objects', async () => {
    const edits: unknown[] = [];
    render(<AssessmentControlsTable rows={[row]} index={null} onEdit={(_, parts) => edits.push(parts)} />);
    await userEvent.type(screen.getByTestId('ap-objective-input'), '!');
    expect(edits).toEqual([[{ name: 'assessment-objective', prose: 'O!' }, row.parts[1]]]);
  });
});
