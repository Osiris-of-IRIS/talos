/**
 * The bootstrap assistant in two steps (ADR-0111 §2): style and source first, then information types and responsibilities. Going back keeps
 * what was typed; a reload starts at the first step. Decision IDs: ADR-0001, ADR-0111, ADR-0096. Covers TEST-BOOTSTRAP-15.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import bsi from '../data/bsi/grundschutz-plusplus-people-excerpt.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { parseOscalDocument } from '@/models/envelope';
import type { Catalog } from '@/models/catalog';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { BootstrapAssistantPage } from '@/features/bootstrap/BootstrapAssistantPage';
import { en } from '../resolvedTexts';
import { hasUnsavedChanges } from '@/shared/unsavedChanges';

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({ rows: [{ title: 'IT-Systeme', typ: 'IT-Systeme', uuid: 'cat-it' }], fromCache: false })),
}));

const catalog = parseOscalDocument<Catalog>(bsi).artifact;
const OTHER = '5a5a5a5a-0000-4000-8000-000000000001';

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [] });
  await act(async () => {
    await useAssetsStore.getState().importCsvTrio('uuid,title\nserver,Server\n', 'asset-id,name,asset-type\nS1,Server 1,server\n', 'asset_type_uuid,targetobj_class_uuid\nserver,cat-it\n');
    const store = (artifact: Catalog) => ArtifactRepository.forType<Catalog>('catalog').create({ uuid: artifact.uuid, type: 'catalog', origin: 'imported', artifact });
    await store(catalog);
    await store({ ...catalog, uuid: OTHER, metadata: { ...catalog.metadata, title: 'Another catalog', documentIds: [] } });
  });
});

function open(path = '/bootstrap') {
  const router = createMemoryRouter([{ path: '/bootstrap', element: <BootstrapAssistantPage /> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}
async function chooseBsi(user: UserEvent, uuid = catalog.uuid) {
  await user.click(await screen.findByTestId('bootstrap-methodology-bsi'));
  await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), uuid);
}
async function next(user: UserEvent) {
  await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
  await user.click(screen.getByTestId('bootstrap-next'));
}
const lead = () => within(screen.getAllByTestId('resp-row').find((r) => r.dataset.practice === 'KONF')!).getAllByTestId('resp-roles')[0]!;

describe('two steps (TEST-BOOTSTRAP-15)', () => {
  it('shows only style and source first, and says what is missing', async () => {
    const user = userEvent.setup();
    open();
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('Step 1 of 2');
    expect(screen.queryByTestId('bootstrap-default-information-types')).toBeNull();
    expect(screen.queryByTestId('bootstrap-generate')).toBeNull();
    expect(screen.getByTestId('bootstrap-next')).toBeDisabled();
    expect(screen.getByTestId('bootstrap-next')).toHaveAccessibleDescription(/Profile/);
    await user.click(screen.getByTestId('bootstrap-methodology-single-system'));
    expect(screen.getByTestId('bootstrap-next')).toHaveAccessibleDescription(/Asset.*Baseline/);
    await user.selectOptions(screen.getByTestId('bootstrap-single-source-select'), catalog.uuid);
    expect(screen.getByTestId('bootstrap-next')).toHaveAccessibleDescription(/Asset$/);
    // Checked and usable, but still without an asset.
    await act(async () => void (await checkRecordCompliance((await ArtifactRepository.forType<Catalog>('catalog').get(catalog.uuid))!)));
    await waitFor(() => expect(screen.queryByText(en.gate_checking!)).toBeNull());
    expect(screen.getByTestId('bootstrap-next')).toBeDisabled();
    await chooseBsi(user);
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    expect(screen.getByTestId('bootstrap-next')).not.toHaveAccessibleDescription();
  });

  it('the second step names the choice and takes the focus; back and forward keep what was typed', async () => {
    const user = userEvent.setup();
    const router = open();
    await chooseBsi(user);
    await next(user);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent('Step 2 of 2');
    expect(heading).toHaveFocus();
    expect(screen.getByTestId('bootstrap-choice')).toHaveTextContent(catalog.metadata.title);
    expect(screen.getByTestId('bootstrap-choice')).toHaveTextContent('BSI-style');
    expect(screen.queryByTestId('bootstrap-methodology-bsi')).toBeNull();
    await user.type(screen.getByTestId('bootstrap-default-information-types'), 'Office documents');
    await user.click(screen.getByTestId('resp-open'));
    await user.selectOptions(within(lead()).getByRole('combobox'), 'Help desk');

    await act(() => router.navigate(-1));
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Step 1 of 2');
    expect(screen.getByTestId('bootstrap-catalog-select')).toHaveValue(catalog.uuid);
    expect(screen.getByTestId('bootstrap-roles-note')).toHaveTextContent(/roles/);
    expect(hasUnsavedChanges()).toBe(true);

    await next(user);
    expect(screen.getByTestId('bootstrap-default-information-types')).toHaveValue('Office documents');
    expect(lead()).toHaveTextContent('Help desk');
  });

  it('with another source the roles start again and the information types stay; back at the first source its roles are there', async () => {
    const user = userEvent.setup();
    open();
    await chooseBsi(user);
    await next(user);
    await user.type(screen.getByTestId('bootstrap-default-information-types'), 'Office documents');
    await user.click(screen.getByTestId('resp-open'));
    await user.type(screen.getByTestId('resp-new-role'), 'Haustechnik{Enter}');
    await user.selectOptions(within(lead()).getByRole('combobox'), 'Haustechnik');
    await user.click(screen.getByTestId('bootstrap-back'));
    await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), OTHER);
    expect(screen.queryByTestId('bootstrap-roles-note')).toBeNull();
    await next(user);
    expect(screen.getByTestId('bootstrap-default-information-types')).toHaveValue('Office documents');
    expect(within(lead()).queryByRole('button', { name: /^Remove/ })).toBeNull();
    // What waits at the other source is unsaved input too (ADR-0096).
    await user.clear(screen.getByTestId('bootstrap-default-information-types'));
    expect(hasUnsavedChanges()).toBe(true);

    await user.click(screen.getByTestId('bootstrap-back'));
    await user.click(screen.getByTestId('bootstrap-methodology-nist'));
    await user.click(screen.getByTestId('bootstrap-methodology-bsi'));
    await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), catalog.uuid);
    expect(screen.getByTestId('bootstrap-roles-note')).toBeInTheDocument();
    await next(user);
    expect(within(lead()).getByRole('button', { name: /^Remove Haustechnik/ })).toBeInTheDocument();
  });

  it('a run settles the roles of its source: nothing is unsaved, and they are where the next run starts', async () => {
    const user = userEvent.setup();
    open();
    await chooseBsi(user);
    await next(user);
    await user.click(screen.getByTestId('resp-open'));
    await user.selectOptions(within(lead()).getByRole('combobox'), 'Help desk');
    await user.click(screen.getByTestId('bootstrap-generate'));
    await screen.findByTestId('bootstrap-result');
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
  });

  it('a double-click on "Next" does not start a run: "Generate" can be right under the pointer then', async () => {
    const user = userEvent.setup();
    open();
    await chooseBsi(user);
    await next(user);
    fireEvent.click(screen.getByTestId('bootstrap-generate'), { detail: 2 });
    expect(screen.getByTestId('bootstrap-generate')).toBeEnabled(); // it would say "Generating…"
    fireEvent.click(screen.getByTestId('bootstrap-generate'), { detail: 1 });
    expect(await screen.findByTestId('bootstrap-result')).toBeInTheDocument();
  });

  it('starts at the first step when the second is opened without a choice, and stays there while one chooses', async () => {
    const user = userEvent.setup();
    const router = open('/bootstrap?step=2');
    await chooseBsi(user);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Step 1 of 2');
    expect(router.state.location.search).toBe('');
  });
});
