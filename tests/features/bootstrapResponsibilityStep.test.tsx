/**
 * The step "Who is responsible?" of the bootstrap assistant (ADR-0099 §2–§3): optional, by practice, prefilled from earlier runs.
 * Decision IDs: ADR-0001, ADR-0099, ADR-0106, ADR-0107. Covers TEST-RESP-05.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import bsi from '../data/bsi/grundschutz-plusplus-people-excerpt.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { changePeople, loadPeople } from '@/data/peopleStore';
import { parseOscalDocument } from '@/models/envelope';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { BootstrapAssistantPage } from '@/features/bootstrap/BootstrapAssistantPage';

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({ rows: [{ title: 'IT-Systeme', typ: 'IT-Systeme', uuid: 'cat-it' }], fromCache: false })),
}));

const catalog = parseOscalDocument<Catalog>(bsi).artifact;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [] });
  await act(async () => {
    await useAssetsStore.getState().importCsvTrio('uuid,title\nserver,Server\n', 'asset-id,name,asset-type\nS1,Server 1,server\n', 'asset_type_uuid,targetobj_class_uuid\nserver,cat-it\n');
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: catalog.uuid, type: 'catalog', origin: 'imported', artifact: catalog });
  });
});

const row = (key: string) => screen.getAllByTestId('resp-row').find((r) => r.dataset.practice === key)!;
const lead = (key: string) => within(row(key)).getAllByTestId('resp-roles')[0]!;
async function open(user: UserEvent) {
  const view = render(<MemoryRouter><BootstrapAssistantPage /></MemoryRouter>);
  await user.click(await screen.findByTestId('bootstrap-methodology-bsi'));
  expect(screen.queryByTestId('bootstrap-responsibilities')).not.toBeInTheDocument();
  await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), catalog.uuid);
  await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
  await user.click(screen.getByTestId('bootstrap-next'));
  await user.click(await screen.findByTestId('resp-open'));
  return view;
}
const values = async () => (await ArtifactRepository.forType<Profile>('profile').getAll()).flatMap((p) => p.artifact.modify?.setParameters ?? []).map((s) => s.values!.join());

it('assigns a role to a practice, passes it on, and starts from there the next time', async () => {
  const user = userEvent.setup();
  const { unmount } = await open(user);
  expect(screen.getAllByTestId('resp-row')).toHaveLength(15);
  await user.type(screen.getByTestId('resp-new-role'), 'Haustechnik{Enter}');
  await user.selectOptions(within(lead('GEB')).getByRole('combobox'), 'Help desk');
  await user.selectOptions(within(lead('BER')).getByRole('combobox'), 'Haustechnik');
  await user.click(within(row('BER')).getByText('4 further responsibilities'));
  const within3 = () => within(row('BER')).getAllByTestId('resp-roles').slice(1);
  expect(within3().map((r) => [r.dataset.inherited, r.textContent?.includes('from the practice')])).toEqual(Array(4).fill(['true', true]));
  // One is left open, one gets its own role and then follows again.
  await user.click(within(within3()[0]!).getByRole('button', { name: /^Remove Haustechnik from/ }));
  await user.selectOptions(within(within3()[1]!).getByRole('combobox'), 'Asset owner');
  expect(within3()[1]).toHaveTextContent(/Haustechnik.*Asset owner/);
  await user.click(within(within3()[1]!).getByRole('button', { name: 'Same as the practice' }));
  expect(within3()[1]).toHaveAttribute('data-inherited', 'true');

  await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
  await user.click(screen.getByTestId('bootstrap-generate'));
  await screen.findByTestId('bootstrap-result');
  // The list of roles in GC.9.1.1, then the tasks and three of four within.
  expect(await values()).toEqual(['Help desk,Haustechnik', 'Haustechnik', 'Haustechnik', 'Haustechnik', 'Haustechnik']);
  // No asset is a site: the profile that would name the help desk does not exist, and TALOS says so.
  expect(screen.getByTestId('bootstrap-warnings')).toHaveTextContent('Nobody was made responsible for GEB.1.1.2, GEB.3.3.3, GEB.4.2, GEB.7.1');
  expect((await loadPeople()).roles).toEqual([{ id: 'haustechnik', title: 'Haustechnik' }]);
  unmount();

  await open(user);
  await waitFor(() => expect(lead('BER')).toHaveTextContent('Haustechnik'));
  expect(within3()[0]).toHaveAttribute('data-inherited', 'false');
  expect(within(within3()[0]!).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
}, 20_000);

it('changes nothing when nobody opens it', async () => {
  const user = userEvent.setup();
  await open(user);
  await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
  await user.click(screen.getByTestId('bootstrap-generate'));
  await screen.findByTestId('bootstrap-result');
  expect(await values()).toEqual([]);
  const ssps = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
  expect(JSON.stringify(ssps)).not.toContain('responsibleRoles');
});

it('says who is missing while it is closed, and fills it with suggestions on a click only (ADR-0107)', async () => {
  const user = userEvent.setup();
  await changePeople(() => ({ roles: [{ id: 'it', title: 'IT-Betrieb' }, { id: 'buying', title: 'Einkaufsleitung' }], people: [] }));
  await open(user);
  await waitFor(() => expect(screen.getByTestId('resp-suggest')).toHaveTextContent('(13)'));
  expect(screen.getByTestId('resp-state')).toHaveTextContent('0 of 15 practices have a role. Without a role: GC, ASST,');
  await user.selectOptions(within(lead('KONF')).getByRole('combobox'), 'Help desk');
  expect(screen.getByTestId('resp-state')).toHaveTextContent('1 of 15');
  await user.click(screen.getByTestId('resp-open'));
  expect(screen.getByTestId('resp-table').closest('details')).not.toHaveAttribute('open');

  await user.click(screen.getByTestId('resp-suggest'));
  // Open again, to be checked; what was chosen stays.
  expect(screen.getByTestId('resp-table').closest('details')).toHaveAttribute('open');
  expect(screen.getByTestId('resp-suggested')).toHaveTextContent('Check whether they fit');
  expect(lead('KONF')).toHaveTextContent('Help desk');
  expect(lead('KONF')).not.toHaveTextContent(/IT-Betrieb\s*—/);
  expect(within(lead('BER')).getByRole('button', { name: 'Remove IT-Betrieb from Berechtigung' })).toBeInTheDocument();
  expect(within(lead('BES')).getByRole('button', { name: /^Remove Einkaufsleitung/ })).toBeInTheDocument();
  // The officer is asked for beside the practice.
  expect(within(row('GC')).getAllByTestId('resp-roles').slice(0, 2).every((r) => r.textContent!.includes('Information security officer'))).toBe(true);
  // For these there is neither a role of the user nor one of OSCAL.
  expect(screen.getByTestId('resp-state')).toHaveTextContent('12 of 15 practices have a role. Without a role: PERS, GEB, DEV.');
  expect(screen.queryByTestId('resp-suggest')).not.toBeInTheDocument();
});

it('the result can be closed and shown again (ADR-0106)', async () => {
  const user = userEvent.setup();
  await open(user);
  await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
  expect(screen.queryByTestId('bootstrap-result-open')).not.toBeInTheDocument();
  await user.click(screen.getByTestId('bootstrap-generate'));
  await user.click(await screen.findByTestId('bootstrap-result-close'));
  expect(screen.queryByTestId('bootstrap-result')).not.toBeInTheDocument();
  await user.click(screen.getByTestId('bootstrap-result-open'));
  expect(screen.getByTestId('bootstrap-result')).toBeVisible();
});
