/**
 * Tabs, search and filters of the Assets page (ADR-0106 §4). Decision IDs: ADR-0001, ADR-0106, ADR-0027, ADR-0031. Covers TEST-ASSET-10.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useAssetsStore } from '@/features/assets/store';
import { AssetsListPage } from '@/features/assets/AssetsListPage';
import { ToastProvider } from '@/shared/toast';

const Address = () => <output data-testid="address">{useLocation().search}</output>;
const show = (at = '/assets') => render(<ToastProvider><MemoryRouter initialEntries={[at]}><AssetsListPage /><Address /></MemoryRouter></ToastProvider>);

/** 30 servers, every third of high need, and one laptop. */
const seed = () =>
  act(() =>
    useAssetsStore.getState().importCsvTrio(
      'uuid,title\nserver,Server\nlaptop,Laptop\n',
      `asset-id,name,asset-type,description,security-sensitivity-level,information-types\n${Array.from({ length: 30 }, (_, i) => `S${i},Machine ${i},server,,${i % 3 ? 'normal' : 'hoch'},`).join('\n')}\nL1,Travel,laptop,,normal,\n`,
      'asset_type_uuid,targetobj_class_uuid\n',
    ),
  );

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({ assets: [], assetTypes: [], loading: false, error: null, warnings: [], selected: new Set() });
});
const rows = () => screen.queryAllByTestId('assets-row');

it('opens on loading while there is nothing, and on the list once there are assets', async () => {
  show();
  expect(await screen.findByTestId('tab-load')).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByTestId('assets-load-example')).toBeVisible();
  await seed();
  await waitFor(() => expect(screen.getByTestId('tab-list')).toHaveAttribute('aria-selected', 'true'));
  expect(screen.getByTestId('assets-upload-submit')).not.toBeVisible();
});

it('shows 25 rows, then more', async () => {
  await seed();
  show();
  await waitFor(() => expect(rows()).toHaveLength(25));
  expect(screen.getByTestId('assets-shown')).toHaveTextContent('31');
  await userEvent.click(screen.getByTestId('assets-more'));
  expect(rows()).toHaveLength(31);
  expect(screen.queryByTestId('assets-more')).not.toBeInTheDocument();
});

it('searches and filters, keeps it in the address, and can be reset', async () => {
  const user = userEvent.setup();
  await seed();
  show('/assets?need=hoch');
  await waitFor(() => expect(rows()).toHaveLength(10));
  await user.type(screen.getByTestId('assets-search'), 'machine 1');
  expect(rows().map((r) => within(r).getByText(/^Machine/).textContent)).toEqual(['Machine 12', 'Machine 15', 'Machine 18', 'Machine 21']);
  expect(screen.getByTestId('address')).toHaveTextContent('need=hoch&q=machine+1');
  await user.selectOptions(screen.getByTestId('assets-filter-type'), 'laptop');
  expect(rows()).toHaveLength(0);
  expect(screen.getByTestId('assets-no-match')).toBeVisible();
  await user.click(screen.getByTestId('assets-filter-reset'));
  expect(rows()).toHaveLength(25);
  expect(screen.getByTestId('address')).toBeEmptyDOMElement();
});

it('bulk actions never touch what the filter hides, but take what is not drawn yet', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('confirm', () => true);
  await seed();
  show();
  await waitFor(() => expect(rows()).toHaveLength(25));
  await user.click(screen.getByTestId('assets-select-all'));
  expect(screen.getByTestId('assets-selected-count')).toHaveTextContent('31');
  await user.selectOptions(screen.getByTestId('assets-filter-type'), 'laptop');
  expect(screen.getByTestId('assets-selected-count')).toHaveTextContent(/^1 /);
  await user.click(screen.getByTestId('assets-delete-selected'));
  await waitFor(() => expect(useAssetsStore.getState().assets).toHaveLength(30));
  expect(useAssetsStore.getState().assets.some((a) => a.assetId === 'L1')).toBe(false);
  vi.unstubAllGlobals();
});

it('selecting all in a filter keeps what is selected elsewhere', async () => {
  const user = userEvent.setup();
  await seed();
  show();
  await waitFor(() => expect(rows()).toHaveLength(25));
  await user.click(within(rows()[0]!).getByRole('checkbox'));
  await user.selectOptions(screen.getByTestId('assets-filter-type'), 'laptop');
  await user.click(screen.getByTestId('assets-select-all'));
  await user.click(screen.getByTestId('assets-filter-reset'));
  expect(screen.getByTestId('assets-selected-count')).toHaveTextContent(/^2 /);
});

it('shows the list after another one was loaded over it', async () => {
  const user = userEvent.setup();
  await seed();
  show('/assets?tab=load');
  const json = JSON.stringify({ assetTypes: [{ uuid: 'server', title: 'Server', targetObjectCategoryUuids: [] }], assets: [{ assetId: 'N1', name: 'New one', assetType: 'server' }] });
  await user.upload(await screen.findByTestId('assets-upload-json'), new File([json], 'assets.json', { type: 'application/json' }));
  await user.click(screen.getByTestId('assets-upload-json-submit'));
  await waitFor(() => expect(screen.getByTestId('tab-list')).toHaveAttribute('aria-selected', 'true'));
  expect(rows().map((r) => within(r).getByText('New one'))).toHaveLength(1);
});

it('a filter goes with the list it was for', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('confirm', () => true);
  await seed();
  show('/assets?q=machine&need=hoch');
  await waitFor(() => expect(rows()).toHaveLength(10));
  await user.click(screen.getByTestId('assets-clear'));
  await waitFor(() => expect(screen.getByTestId('tab-load')).toHaveAttribute('aria-selected', 'true'));
  await waitFor(() => expect(screen.getByTestId('address')).toBeEmptyDOMElement());
  await seed();
  await waitFor(() => expect(rows()).toHaveLength(25));
  vi.unstubAllGlobals();
});
