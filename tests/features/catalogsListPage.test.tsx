/**
 * Catalogs list page: upload/list/delete + bulk selection (ADR-0027).
 * Covers TEST-CAT-01.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useCatalogsStore } from '@/features/catalogs/store';
import { CatalogsListPage } from '@/features/catalogs/CatalogsListPage';
import { ToastProvider } from '@/shared/toast';
import golden from '../data/catalog-minimal.json';

const goldenText = JSON.stringify(golden);

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <CatalogsListPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useCatalogsStore.setState({ items: [], loading: false, error: null, selected: new Set() });
});

describe('list page', () => {
  it('shows the empty state, then the imported catalog', async () => {
    renderPage();
    expect(await screen.findByTestId('catalog-empty')).toBeInTheDocument();
    await act(async () => {
      await useCatalogsStore.getState().importFromText(goldenText);
    });
    await waitFor(() => expect(screen.getByText('BSI Kernel (excerpt)')).toBeInTheDocument());
  });
});

describe('bulk selection (ADR-0027)', () => {
  it('toggles a row checkbox and shows the bulk-actions bar', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useCatalogsStore.getState().importFromText(goldenText);
    });
    renderPage();
    expect(screen.queryByTestId('catalog-bulk-actions')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('catalog-select-item'));
    expect(screen.getByTestId('catalog-selected-count')).toHaveTextContent('1');
  });

  it('download-selected: a catalog without a creator is not skipped — the draft dialog lists the creator issue (PO 2026-12-05)', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useCatalogsStore.getState().importFromText(goldenText);
    });
    renderPage();
    await user.click(screen.getByTestId('catalog-select-item'));
    await user.click(screen.getByTestId('catalog-download-selected'));
    const dialog = await screen.findByTestId('export-dialog');
    expect(dialog).toHaveTextContent('BSI Kernel (excerpt)');
    expect(dialog).toHaveTextContent('No creator assigned (TALOS rule, ADR-0019)');
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('delete-selected removes the selected items only after confirmation', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useCatalogsStore.getState().importFromText(goldenText);
    });
    renderPage();
    await user.click(screen.getByTestId('catalog-select-item'));

    globalThis.confirm = () => false;
    await user.click(screen.getByTestId('catalog-delete-selected'));
    expect(useCatalogsStore.getState().items).toHaveLength(1);

    globalThis.confirm = () => true;
    await user.click(screen.getByTestId('catalog-delete-selected'));
    await waitFor(() => expect(useCatalogsStore.getState().items).toHaveLength(0));
  });
});
