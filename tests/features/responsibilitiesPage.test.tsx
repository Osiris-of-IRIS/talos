/**
 * The page "Responsibilities" (ADR-0099 §6) and the way to a person and back (ADR-0100): add somebody, their file and mail, the answer
 * page, and the answer as proposals. Decision IDs: ADR-0001, ADR-0099, ADR-0100. Covers TEST-PEOPLE-02.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import * as fileIo from '@/data/fileIo';
import { loadPeople, savePeople } from '@/data/peopleStore';
import type { SystemSecurityPlan } from '@/models/ssp';
import { refreshAutomation, useAutomation } from '@/features/automation/store';
import { Proposals } from '@/features/automation/Proposals';
import { AnswerPage } from '@/features/responsibilities/AnswerPage';
import { ResponsibilitiesPage } from '@/features/responsibilities/ResponsibilitiesPage';
import { createBlankSsp } from '@/features/ssps/blank';

// adr_refs: ["ADR-0099", "ADR-0100"]
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  await savePeople({ roles: [], people: [] });
  const ssp = createBlankSsp();
  ssp.metadata.title = 'Mail';
  ssp.metadata.roles = [{ id: 'it', title: 'Leitung IT' }];
  ssp.controlImplementation.implementedRequirements = ['A.1', 'A.2'].map((controlId, i) => ({ uuid: `bbbbbbbb-0000-4000-8000-00000000000${i}`, controlId, responsibleRoles: [{ roleId: 'it' }] }));
  await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
});

const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/responsibilities" element={<ResponsibilitiesPage />} />
        <Route path="/responsibilities/answer" element={<AnswerPage />} />
        <Route path="/proposals" element={<Proposals />} />
      </Routes>
    </MemoryRouter>,
  );
const file = (text: string) => new File([text], 'x.json', { type: 'application/json' });

it('shows gaps, takes a person, and brings their answer back', async () => {
  const download = vi.spyOn(fileIo, 'downloadTextFile').mockImplementation(() => {});
  const user = userEvent.setup();
  const page = show('/responsibilities?tab=gaps');
  const kinds = () => screen.getAllByTestId('gap').map((g) => g.dataset.kind);
  await screen.findByTestId('gaps');
  expect(kinds()).toEqual(['system', 'role']);

  await user.click(screen.getByTestId('tab-people'));
  expect(screen.getByTestId('person-save')).toBeDisabled();
  await user.type(screen.getByTestId('person-name'), 'Erika Muster');
  await user.type(screen.getByTestId('person-email'), 'erika');
  expect(screen.getByTestId('person-save')).toBeDisabled(); // no address
  await user.type(screen.getByTestId('person-email'), '@example.org');
  await user.click(screen.getByRole('checkbox', { name: 'Leitung IT' }));
  await user.click(screen.getByTestId('person-save'));
  await waitFor(() => expect(screen.getByTestId('person-duties')).toHaveTextContent('2'));
  expect((await loadPeople()).people).toMatchObject([{ name: 'Erika Muster', roleIds: ['it'] }]);
  const mail = decodeURIComponent(screen.getByTestId('person-mail').getAttribute('href')!);
  expect(mail).toContain('mailto:erika@example.org?');
  expect(mail).toContain('- A.1 (Mail)');
  expect(mail.indexOf('#/responsibilities/answer')).toBeLessThan(mail.indexOf('- A.1')); // a long list may be cut
  await user.click(screen.getByTestId('tab-gaps'));
  expect(kinds()).toEqual(['system']);
  await user.click(screen.getByTestId('tab-roles'));
  expect(screen.getByTestId('role-use')).toHaveTextContent(/Leitung IT \(2\) · Erika Muster/);
  await user.click(screen.getByTestId('tab-people'));
  await user.click(screen.getByTestId('person-file'));
  const sent = download.mock.lastCall![0];
  page.unmount();

  const answer = show('/responsibilities/answer');
  await user.upload(screen.getByTestId('answer-request'), file(sent));
  const items = await screen.findAllByTestId('answer-item');
  expect(items).toHaveLength(2);
  await user.click(within(items[0]!).getByTestId('answer-other'));
  expect(screen.getByTestId('answer-save')).toBeDisabled(); // who?
  await user.type(within(items[0]!).getByTestId('answer-other-name'), 'Otto Neu');
  await user.click(screen.getByTestId('answer-confirm-all'));
  expect(within(items[0]!).getByTestId('answer-other')).toBeChecked();
  expect(within(items[1]!).getByTestId('answer-confirm')).toBeChecked();
  await user.click(screen.getByTestId('answer-save'));
  expect(screen.getByTestId('answer-done')).toBeInTheDocument();
  const back = download.mock.lastCall![0];
  answer.unmount();

  const again = show('/responsibilities?tab=people');
  await user.upload(await screen.findByTestId('answer-file'), file(back));
  expect(await screen.findByTestId('answer-outcome')).toHaveTextContent('2 changes are proposed');
  again.unmount();
  expect(useAutomation.getState().proposals).toHaveLength(2);
  show('/proposals');
  expect(screen.getAllByTestId('automation-proposal').map((p) => p.textContent)).toEqual([
    expect.stringContaining('Otto Neu instead of Erika Muster for the role “Leitung IT”.'),
    expect.stringContaining('Erika Muster takes on the role “Leitung IT”.'),
  ]);
  // One by one: there is no button for all.
  expect(screen.queryByTestId('automation-accept-all')).not.toBeInTheDocument();
  await user.click(screen.getAllByTestId('automation-accept')[0]!);
  await waitFor(async () => expect((await loadPeople()).people.map((p) => p.name)).toEqual(['Erika Muster', 'Otto Neu']));
}, 20_000);

it('refuses a file that is something else, on both pages', async () => {
  const user = userEvent.setup();
  const first = show('/responsibilities/answer');
  await user.upload(screen.getByTestId('answer-request'), file('{"catalog":{}}'));
  expect(await screen.findByTestId('answer-error')).toHaveTextContent('no responsibilities');
  first.unmount();
  show('/responsibilities?tab=people');
  await user.upload(await screen.findByTestId('answer-file'), file('nope'));
  expect(await screen.findByTestId('answer-outcome')).toHaveTextContent('no responsibilities');
});

it('keeps the documents when somebody is removed from the list', async () => {
  await savePeople({ roles: [], people: [{ uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika', roleIds: [] }] });
  vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
  const user = userEvent.setup();
  show('/responsibilities?tab=people');
  await user.click(await screen.findByRole('button', { name: 'Remove Erika' }));
  await waitFor(() => expect(screen.queryByTestId('person')).not.toBeInTheDocument());
});
