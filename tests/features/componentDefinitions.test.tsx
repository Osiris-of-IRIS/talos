/**
 * Component-definition feature: store + list + detail. Decision IDs: ADR-0001, ADR-0004.
 * Covers TEST-CDEF-01 (feature_registry IMPL-001).
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useComponentDefinitionsStore } from '@/features/componentDefinitions/store';
import { ComponentDefinitionsListPage } from '@/features/componentDefinitions/ComponentDefinitionsListPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import golden from '../data/component-definition-minimal.json';
import offVersion from '../data/component-definition-v1_1.json';
import { MINIMAL_CDEF_SOURCE, storeReferenced } from '../data/referencedDocument';

/** jsdom has no object URLs; capture downloads instead of navigating. */
function stubDownloads() {
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}

afterEach(() => {
  vi.restoreAllMocks();
});


const goldenText = JSON.stringify(golden);

function renderListPage() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <ComponentDefinitionsListPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

function renderDetailAt(uuid: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/component-definitions/${uuid}`]}>
        <Routes>
          <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useComponentDefinitionsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
});

/** The golden document as another document (own uuid, no shared identity, ADR-0043). */
function goldenVariant(n: number): string {
  const doc = JSON.parse(goldenText) as {
    'component-definition': { uuid: string; metadata: { 'document-ids'?: { identifier: string }[] } };
  };
  doc['component-definition'].uuid = `0000000${n}-0000-4000-8000-00000000cd0${n}`;
  doc['component-definition'].metadata['document-ids'] = [{ identifier: `0000000${n}-0000-4000-8000-0000000d0c0${n}` }];
  return JSON.stringify(doc);
}

describe('store', () => {
  it('imports, lists, and removes; the same document twice stays one entry (ADR-0043)', async () => {
    const store = useComponentDefinitionsStore.getState();
    const uuid = (await store.importFromText(goldenText)).uuid!;
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(1);

    expect((await store.importFromText(goldenText)).outcome).toBe('already-loaded');
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(1);
    await store.importFromText(goldenVariant(1));
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(2);
    const uuids = useComponentDefinitionsStore.getState().items.map((r) => r.uuid);
    expect(new Set(uuids).size).toBe(2);

    await store.remove(uuid);
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(1);
  });

  it('rejects a non-component-definition document', async () => {
    const ssp = JSON.stringify({ 'system-security-plan': { uuid: 'x', metadata: { title: 't' } } });
    await expect(useComponentDefinitionsStore.getState().importFromText(ssp)).rejects.toThrow(
      /Expected a component-definition/,
    );
  });

  it('removing a single item also drops it from the selection, if selected', async () => {
    const store = useComponentDefinitionsStore.getState();
    const uuid = (await store.importFromText(goldenText)).uuid!;
    store.toggleSelected(uuid);
    expect(useComponentDefinitionsStore.getState().selected.has(uuid)).toBe(true);

    await store.remove(uuid);
    expect(useComponentDefinitionsStore.getState().selected.has(uuid)).toBe(false);
  });

  it('removeMany deletes every given uuid in one reload and clears the selection (ADR-0027)', async () => {
    const store = useComponentDefinitionsStore.getState();
    const uuidA = (await store.importFromText(goldenVariant(1))).uuid!;
    const uuidB = (await store.importFromText(goldenVariant(2))).uuid!;
    const uuidC = (await store.importFromText(goldenVariant(3))).uuid!;
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(3);

    store.toggleSelected(uuidA);
    store.toggleSelected(uuidB);
    await useComponentDefinitionsStore.getState().removeMany([uuidA, uuidB]);

    const state = useComponentDefinitionsStore.getState();
    expect(state.items.map((r) => r.uuid)).toEqual([uuidC]);
    expect(state.selected.size).toBe(0);
  });
});

describe('list page', () => {
  it('shows the empty state, then the imported item', async () => {
    renderListPage();
    expect(await screen.findByTestId('compdef-empty')).toBeInTheDocument();

    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(goldenText);
    });
    await waitFor(() => expect(screen.getByText('Passwortrichtlinie')).toBeInTheDocument());
  });

  it('surfaces a yellow warning when importing an off-version (1.x) OSCAL file (ADR-0007)', async () => {
    renderListPage();
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(JSON.stringify(offVersion));
    });
    // stored despite the version, and the non-blocking warning is shown
    expect(useComponentDefinitionsStore.getState().warnings).toHaveLength(1);
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveAttribute('data-level', 'warning');
    expect(toast).toHaveTextContent('Imported as OSCAL 1.1.2; exporting will normalize to 1.2.3.');
    expect(screen.getByText('Legacy-Komponente (OSCAL 1.1.2)')).toBeInTheDocument();
  });

  it('shows the off-version warning in the UI language (de), not the English log text (ADR-0012)', async () => {
    render(
      <I18nProvider language="de">
        <ToastProvider>
          <MemoryRouter>
            <ComponentDefinitionsListPage />
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>,
    );
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(JSON.stringify(offVersion));
    });
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveAttribute('data-level', 'warning');
    expect(toast).toHaveTextContent('Als OSCAL 1.1.2 importiert; beim Export wird auf 1.2.3 normalisiert.');
  });

  it('imports a 1.2.2 file (another 1.2.x patch) without any warning toast (ADR-0007 amendment)', async () => {
    renderListPage();
    const doc = structuredClone(golden) as unknown as { 'component-definition': { metadata: Record<string, unknown> } };
    doc['component-definition'].metadata['oscal-version'] = '1.2.2';
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(JSON.stringify(doc));
    });
    await waitFor(() => expect(screen.getByText('Passwortrichtlinie')).toBeInTheDocument());
    expect(useComponentDefinitionsStore.getState().warnings).toEqual([]);
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });
});

describe('bulk selection (ADR-0027)', () => {
  it('toggles a row checkbox and shows/hides the bulk-actions bar', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(goldenText);
    });
    renderListPage();
    expect(screen.queryByTestId('compdef-bulk-actions')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('compdef-select-item'));
    expect(screen.getByTestId('compdef-bulk-actions')).toBeInTheDocument();
    expect(screen.getByTestId('compdef-selected-count')).toHaveTextContent('1');

    await user.click(screen.getByTestId('compdef-select-item'));
    expect(screen.queryByTestId('compdef-bulk-actions')).not.toBeInTheDocument();
  });

  it('select-all selects every item, then toggling it again clears the selection', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(goldenVariant(1));
      await useComponentDefinitionsStore.getState().importFromText(goldenVariant(2));
    });
    renderListPage();
    await user.click(screen.getByTestId('compdef-select-all'));
    expect(screen.getByTestId('compdef-selected-count')).toHaveTextContent('2');

    await user.click(screen.getByTestId('compdef-select-all'));
    expect(screen.queryByTestId('compdef-bulk-actions')).not.toBeInTheDocument();
  });

  it('download-selected: an item without a creator downloads normally, with a creator warning (PO 2026-12-06)', async () => {
    stubDownloads();
    const user = userEvent.setup();
    await act(async () => {
      await storeReferenced('catalog', MINIMAL_CDEF_SOURCE);
      await useComponentDefinitionsStore.getState().importFromText(goldenText); // no creator by default
    });
    renderListPage();
    await user.click(screen.getByTestId('compdef-select-item'));
    await user.click(screen.getByTestId('compdef-download-selected'));

    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveAttribute('data-level', 'warning');
    expect(toast).toHaveTextContent('Passwortrichtlinie');
    expect(toast).toHaveTextContent('No creator assigned');
    expect(screen.queryByTestId('export-dialog')).not.toBeInTheDocument();
  });

  it('delete-selected asks for confirmation and removes the selected items on confirm', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await useComponentDefinitionsStore.getState().importFromText(goldenText);
    });
    renderListPage();
    await user.click(screen.getByTestId('compdef-select-item'));

    globalThis.confirm = () => false;
    await user.click(screen.getByTestId('compdef-delete-selected'));
    expect(useComponentDefinitionsStore.getState().items).toHaveLength(1); // cancelled, nothing removed

    globalThis.confirm = () => true;
    await user.click(screen.getByTestId('compdef-delete-selected'));
    await waitFor(() => expect(useComponentDefinitionsStore.getState().items).toHaveLength(0));
    expect(screen.queryByTestId('compdef-bulk-actions')).not.toBeInTheDocument();
  });
});

describe('detail page', () => {
  it('renders metadata, components (collapsed by default), and control requirements once expanded', async () => {
    const user = userEvent.setup();
    const uuid = (await useComponentDefinitionsStore.getState().importFromText(goldenText)).uuid!;
    renderDetailAt(uuid);
    expect(await screen.findByTestId('compdef-detail')).toBeInTheDocument();
    await user.click(await screen.findByTestId('tab-components'));
    const summary = screen.getByTestId('compdef-component-summary');
    expect(summary).toHaveTextContent('Password Policy');
    // Full-width bordered box treatment shared across every expandable (UI feedback items 1+4).
    expect(screen.getByTestId('compdef-component')).toHaveClass('collapsible-section');
    expect(summary).toHaveClass('collapsible-toggle');
    // collapsed by default (item 3): requirement detail is not yet in the DOM
    expect(screen.queryByText('IA-5')).not.toBeInTheDocument();

    await user.click(summary);
    expect(screen.getByText('IA-5')).toBeInTheDocument();
  });

  it('shows not-found for an unknown uuid', async () => {
    render(
      <MemoryRouter initialEntries={['/component-definitions/does-not-exist']}>
        <Routes>
          <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('compdef-not-found')).toBeInTheDocument();
  });

  it('downloads without a creator: compliant, no draft dialog, one warning toast (PO 2026-12-06, ADR-0019 amendment)', async () => {
    stubDownloads();
    const user = userEvent.setup();
    // minimal fixture: role "provider", no creator -> compliant with a warning
    await storeReferenced('catalog', MINIMAL_CDEF_SOURCE);
    const uuid = (await useComponentDefinitionsStore.getState().importFromText(goldenText)).uuid!;
    renderDetailAt(uuid);
    await screen.findByTestId('compdef-detail');
    await user.click(screen.getByRole('button', { name: /Download OSCAL/ }));
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveAttribute('data-level', 'warning');
    expect(toast).toHaveTextContent('No creator assigned (warning, ADR-0019)');
    expect(screen.queryByTestId('export-dialog')).not.toBeInTheDocument();
  });
});
