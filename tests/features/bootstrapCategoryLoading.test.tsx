/**
 * SSP bootstrap assistant — Generate waits for the BSI target-object-category hierarchy
 * (ADR-0026, ADR-0039; todo.md follow-up "Bootstrap: generate before the category hierarchy has
 * loaded"). NIST- and BSI-style generation need the hierarchy: before it arrives Generate is
 * disabled with a localized loading note; when loading fails it stays disabled and the localized
 * upstream error (ADR-0039) is shown inline, with a retry. Single System does not use the
 * hierarchy and is never held back by it.
 * Covers TEST-BOOTSTRAP-05.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { ArtifactRepository } from '@/data/artifactRepository';
import { UpstreamLoadError } from '@/data/upstreamFetch';
import {
  loadTargetObjectCategories,
  type LoadedTargetObjectCategories,
} from '@/data/targetObjectCategoryLoader';
import type { SystemSecurityPlan } from '@/models/ssp';
import { BootstrapAssistantPage } from '@/features/bootstrap/BootstrapAssistantPage';
import { en } from '../resolvedTexts';
import catalogDoc from '../data/catalog-target-object-categories.json';

vi.mock('@/data/targetObjectCategoryLoader', () => ({ loadTargetObjectCategories: vi.fn() }));

const ROWS: LoadedTargetObjectCategories = {
  rows: [
    {
      title: 'Anwendungen',
      definition: '',
      typ: 'IT-Systeme',
      category: '',
      synonyms: '',
      parentUuid: undefined,
      uuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871',
    },
  ],
  fromCache: false,
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const loaderMock = vi.mocked(loadTargetObjectCategories);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  loaderMock.mockReset();
  useAssetsStore.setState({
    assets: [],
    assetTypes: [],
    loading: false,
    error: null,
    warnings: [],
  });
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [] });
});

async function seed() {
  await act(async () => {
    await ArtifactRepository.forType('catalog').create({
      uuid: catalogDoc.catalog.uuid,
      type: 'catalog',
      origin: 'user',
      artifact: catalogDoc.catalog,
    });
    await useAssetsStore
      .getState()
      .importCsvTrio(
        'uuid,title\nclient-pc,Desktop\n',
        'asset-id,name,asset-type,description,security-sensitivity-level,information-types\nC001,Finance Clients,client-pc,,normal,\n',
        'asset_type_uuid,targetobj_class_uuid\nclient-pc,7e41ecf5-1831-4691-ad0c-4fc7bbc1b871\n',
      );
  });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <BootstrapAssistantPage />
    </MemoryRouter>,
  );
}

async function pickCatalogBsi(user: ReturnType<typeof userEvent.setup>) {
  // BSI-style shows the catalog picker (NIST-style picks a profile, ADR-0053 §2).
  await waitFor(() => expect(screen.getByTestId('bootstrap-methodology-bsi')).toBeInTheDocument());
  await user.click(screen.getByTestId('bootstrap-methodology-bsi'));
  await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), catalogDoc.catalog.uuid);
}

describe('BootstrapAssistantPage — target-object-category hierarchy loading (TEST-BOOTSTRAP-05)', () => {
  it('keeps the next step closed with a loading note until the hierarchy has loaded, then generates every asset', async () => {
    const pending = deferred<LoadedTargetObjectCategories>();
    loaderMock.mockReturnValue(pending.promise);
    await seed();
    const user = userEvent.setup();
    renderPage();
    await pickCatalogBsi(user);

    // The compliance gate of the picked catalog settles first; the hierarchy is still loading.
    await waitFor(() => expect(screen.queryByText(en.gate_checking)).not.toBeInTheDocument());
    expect(screen.getByTestId('bootstrap-categories-loading')).toHaveTextContent(
      en.bootstrap_categories_loading,
    );
    expect(screen.getByTestId('bootstrap-next')).toBeDisabled();
    // An early click does nothing (before the fix it created only the ISMS SSP).
    await user.click(screen.getByTestId('bootstrap-next'));
    expect(screen.queryByTestId('bootstrap-generate')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bootstrap-result')).not.toBeInTheDocument();
    expect(await ArtifactRepository.forType('systemSecurityPlan').getAll()).toHaveLength(0);

    await act(async () => {
      pending.resolve(ROWS);
      await pending.promise;
    });
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    expect(screen.queryByTestId('bootstrap-categories-loading')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('bootstrap-next'));
    await user.click(screen.getByTestId('bootstrap-generate'));
    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    // ISMS + the one mapped asset — the asset is not skipped.
    const ssps =
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(ssps).toHaveLength(2);
    // The loaded category is known (the early-click bug reported every category as unknown).
    expect(screen.queryByTestId('bootstrap-warnings') ?? document.body).not.toHaveTextContent(
      'Anwendungen',
    );
  });

  it('shows the localized upstream error and keeps the next step closed when the hierarchy cannot be loaded; retry recovers', async () => {
    const problem = {
      resource: 'target-object-categories' as const,
      url: 'https://raw.githubusercontent.com/x/target_object_categories.csv',
      status: 404,
      detail: 'HTTP 404',
    };
    loaderMock.mockRejectedValueOnce(new UpstreamLoadError('nope', problem));
    await seed();
    const user = userEvent.setup();
    renderPage();
    await pickCatalogBsi(user);

    const error = await screen.findByTestId('bootstrap-categories-error');
    expect(error).toHaveTextContent(en.upstream_resource_target_object_categories);
    expect(error).toHaveTextContent(problem.url);
    expect(screen.getByTestId('bootstrap-next')).toBeDisabled();
    expect(screen.queryByTestId('bootstrap-categories-loading')).not.toBeInTheDocument();

    loaderMock.mockResolvedValueOnce(ROWS);
    await user.click(screen.getByTestId('bootstrap-categories-retry'));
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    expect(screen.queryByTestId('bootstrap-categories-error')).not.toBeInTheDocument();
    expect(loaderMock).toHaveBeenCalledTimes(2);
  });

  it('Single System does not wait for the hierarchy (it does not use it)', async () => {
    loaderMock.mockReturnValue(new Promise(() => {}));
    await seed();
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-methodology-single-system')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('bootstrap-methodology-single-system'));
    await user.selectOptions(screen.getByTestId('bootstrap-single-asset-select'), 'C001');
    await user.selectOptions(
      screen.getByTestId('bootstrap-single-source-select'),
      catalogDoc.catalog.uuid,
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    expect(screen.queryByTestId('bootstrap-categories-loading')).not.toBeInTheDocument();
  });
});
