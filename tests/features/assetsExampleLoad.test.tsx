/**
 * "Load example environment" on #/assets (ADR-0042): the shipped Community Institute Auckland workspace loads into an
 * empty workspace directly; into a non-empty one only after a localized replace/merge choice.
 * Loading twice never duplicates. Every load writes a structured log record (decision_ids, counts)
 * and bumps a low-cardinality metric.
 * The example's SSPs and assessments come with it (ADR-0063 §4), and the BSI catalog they need is one
 * click away.
 * Decision IDs: ADR-0001, ADR-0002, ADR-0012, ADR-0026, ADR-0042, ADR-0063.
 * Covers TEST-ASSET-07.
 */
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ArtifactRepository } from '@/data/artifactRepository';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useAssetsStore } from '@/features/assets/store';
import {
  EXAMPLE_WORKSPACE_DECISION_IDS,
  _resetExampleLoadStatsForTests,
  getExampleLoadStats,
  loadExampleWorkspace,
} from '@/features/assets/exampleWorkspace';
import { useEnvironmentStore } from '@/features/assets/environmentStore';
import { AssetsListPage } from '@/features/assets/AssetsListPage';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { de, en } from '../resolvedTexts';

const EXAMPLE_ASSETS = 97;
const EXAMPLE_TYPES = 26;

/** The button is disabled while the page's initial load() runs; clicking it then is a no-op. */
async function readyButton() {
  const tab = await screen.findByTestId('tab-load');
  if (tab.getAttribute('aria-selected') !== 'true') await userEvent.click(tab);
  const button = await screen.findByTestId('assets-load-example');
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

function renderPage(language?: 'de' | 'en') {
  const tree = (
    <ToastProvider>
      <MemoryRouter initialEntries={['/assets']}>
        <AssetsListPage />
      </MemoryRouter>
    </ToastProvider>
  );
  return render(language ? <I18nProvider language={language}>{tree}</I18nProvider> : tree);
}

async function seedOwnAsset() {
  await useAssetsStore
    .getState()
    .importCsvTrio(
      'uuid,title\nown-type,My type\n',
      'asset-id,name,asset-type,description,security-sensitivity-level,information-types\nX001,My own asset,own-type,,normal,\n',
      'asset_type_uuid,targetobj_class_uuid\nown-type,427da6dd-d744-4b2b-88b7-f0a695f21e14\n',
    );
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetExampleLoadStatsForTests();
  useEnvironmentStore.setState(useEnvironmentStore.getInitialState());
  useAssetsStore.setState({
    assets: [],
    assetTypes: [],
    loading: false,
    error: null,
    warnings: [],
    selected: new Set(),
  });
});

describe('loadExampleWorkspace (lazy-loaded shipped data)', () => {
  it('returns the shipped Community Institute Auckland workspace', async () => {
    const ws = await loadExampleWorkspace();
    expect(ws.assets).toHaveLength(EXAMPLE_ASSETS);
    expect(ws.assetTypes).toHaveLength(EXAMPLE_TYPES);
  });
});

describe('useAssetsStore.loadExample', () => {
  it('loads the example into an empty workspace, then a second merge load adds nothing', async () => {
    const first = await useAssetsStore.getState().loadExample('merge');
    expect(useAssetsStore.getState().assets).toHaveLength(EXAMPLE_ASSETS);
    expect(useAssetsStore.getState().assetTypes).toHaveLength(EXAMPLE_TYPES);
    expect(first.assets.added).toBe(EXAMPLE_ASSETS);

    const second = await useAssetsStore.getState().loadExample('merge');
    expect(useAssetsStore.getState().assets).toHaveLength(EXAMPLE_ASSETS);
    expect(useAssetsStore.getState().assetTypes).toHaveLength(EXAMPLE_TYPES);
    expect(second.assets).toMatchObject({ added: 0, skipped: EXAMPLE_ASSETS, keptUserEdits: 0 });
  });

  it('merge keeps the user’s own and edited entries; replace restores the pure example', async () => {
    await seedOwnAsset();
    await useAssetsStore.getState().loadExample('merge');
    expect(useAssetsStore.getState().assets).toHaveLength(EXAMPLE_ASSETS + 1);
    expect(useAssetsStore.getState().assetTypes).toHaveLength(EXAMPLE_TYPES + 1);

    // Edit one example asset the way the JSON round-trip (download → edit → upload) would.
    const edited = useAssetsStore.getState().assets.map((a) => (a.assetId === 'C001' ? { ...a, name: 'Edited' } : a));
    await useAssetsStore
      .getState()
      .importJson(JSON.stringify({ assetTypes: useAssetsStore.getState().assetTypes, assets: edited }));

    const merged = await useAssetsStore.getState().loadExample('merge');
    expect(merged.assets).toMatchObject({ added: 0, keptUserEdits: 1 });
    expect(useAssetsStore.getState().assets.find((a) => a.assetId === 'C001')?.name).toBe('Edited');

    const replaced = await useAssetsStore.getState().loadExample('replace');
    expect(replaced.assets).toMatchObject({ updated: 1, removed: 1 });
    expect(useAssetsStore.getState().assets).toHaveLength(EXAMPLE_ASSETS);
    expect(useAssetsStore.getState().assetTypes).toHaveLength(EXAMPLE_TYPES);
    expect(useAssetsStore.getState().assets.find((a) => a.assetId === 'C001')?.name).not.toBe('Edited');
    expect(useAssetsStore.getState().assets.some((a) => a.assetId === 'X001')).toBe(false);
  });

  it('clears a stale selection', async () => {
    await seedOwnAsset();
    useAssetsStore.getState().toggleSelected('X001');
    await useAssetsStore.getState().loadExample('merge');
    expect(useAssetsStore.getState().selected.size).toBe(0);
  });

  it('logs a structured record with decision_ids and counts, and counts loads per mode', async () => {
    await useAssetsStore.getState().loadExample('merge');
    await useAssetsStore.getState().loadExample('replace');
    const records = logger.getBuffer().filter((r) => r.message === 'Example asset workspace loaded');
    const last = records.at(-1)!;
    expect(last.level).toBe('info');
    expect(last.decisionIds).toEqual(EXAMPLE_WORKSPACE_DECISION_IDS);
    expect(last.decisionIds).toContain('ADR-0042');
    expect(last.context).toMatchObject({
      mode: 'replace',
      assets: { added: 0, updated: 0, skipped: EXAMPLE_ASSETS, removed: 0, keptUserEdits: 0 },
      assetTypes: { added: 0, skipped: EXAMPLE_TYPES },
      totalAssets: EXAMPLE_ASSETS,
      totalAssetTypes: EXAMPLE_TYPES,
      documents: { added: 0, kept: 0, reset: 21 },
    });
    expect(typeof last.context?.durationMs).toBe('number');
    // The first load hit an empty workspace, so it counts as fresh, not merge.
    expect(getExampleLoadStats()).toEqual({ loads: 2, byMode: { fresh: 1, merge: 0, replace: 1 }, failures: 0 });
  });

  it('counts a load into an empty workspace as "fresh"', async () => {
    // The page passes 'merge' when there is nothing to merge with; the metric still says fresh.
    await useAssetsStore.getState().loadExample('merge');
    expect(getExampleLoadStats().byMode).toEqual({ fresh: 1, merge: 0, replace: 0 });
  });
});

/** The number at the tab: the list itself shows 25 at a time (ADR-0106 §4). */
const listed = () => Number(screen.getByTestId('tab-list').textContent?.match(/\d+/)?.[0]);

describe('AssetsListPage — load example environment', () => {
  it('loads directly (no dialog) on an empty workspace', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await readyButton());
    expect(screen.queryByTestId('assets-example-dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(listed()).toBe(EXAMPLE_ASSETS), { timeout: 5000 });
    expect(screen.getByTestId('assets-count')).toHaveTextContent(`${EXAMPLE_ASSETS} assets, ${EXAMPLE_TYPES} asset types`);
    expect(await screen.findByTestId('toast')).toHaveAttribute('data-level', 'success');
  });

  it('asks replace / merge / cancel when the workspace already has assets', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await seedOwnAsset();
    });
    renderPage();
    await user.click(await readyButton());
    const dialog = await screen.findByTestId('assets-example-dialog');
    expect(within(dialog).getByText(/1 assets and 1 asset types/)).toBeInTheDocument();
    // What each button does is said with it (ADR-0082 §2).
    for (const id of ['assets-example-merge', 'assets-example-replace']) expect(within(dialog).getByTestId(id)).toHaveAccessibleDescription(/\w/);

    await user.click(within(dialog).getByTestId('assets-example-cancel'));
    expect(screen.queryByTestId('assets-example-dialog')).not.toBeInTheDocument();
    expect(useAssetsStore.getState().assets).toHaveLength(1);

    await user.click(screen.getByTestId('assets-load-example'));
    await user.click(await screen.findByTestId('assets-example-merge'));
    await waitFor(() => expect(listed()).toBe(EXAMPLE_ASSETS + 1), { timeout: 5000 });

    // The library documents are still on their way (ADR-0081 §5).
    await waitFor(() => expect(screen.getByTestId('assets-load-example')).toBeEnabled(), { timeout: 8000 });
    await user.click(screen.getByTestId('assets-load-example'));
    await user.click(await screen.findByTestId('assets-example-replace'));
    await waitFor(() => expect(listed()).toBe(EXAMPLE_ASSETS), { timeout: 5000 });
  }, 20000);

  it('asks even when only asset types remain (all assets deleted)', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await seedOwnAsset();
      await useAssetsStore.getState().removeMany(['X001']);
    });
    renderPage();
    await user.click(await readyButton());
    expect(await screen.findByTestId('assets-example-dialog')).toBeInTheDocument();
  });

  it('renders the button and dialog from the locale files (de)', async () => {
    const user = userEvent.setup();
    await act(async () => {
      await seedOwnAsset();
    });
    renderPage('de');
    const button = await readyButton();
    expect(button).toHaveTextContent(de.assets_example_button);
    expect(de.assets_example_button).toBe('Beispielumgebung laden');
    expect(en.assets_example_button).toBe('Load example environment');
    await user.click(button);
    const dialog = await screen.findByTestId('assets-example-dialog');
    expect(within(dialog).getByTestId('assets-example-replace')).toHaveTextContent(de.assets_example_replace);
    expect(within(dialog).getByTestId('assets-example-merge')).toHaveTextContent(de.assets_example_merge);
  });
});

describe('AssetsListPage — example documents and the BSI catalog they use (ADR-0063 §4)', () => {
  const catalogText = readFileSync(join(__dirname, '../data/bsi/grundschutz-plusplus-community-institute-excerpt.json'), 'utf-8');
  afterEach(() => vi.unstubAllGlobals());

  it('loads the documents also when BSI has nothing, says so, and imports the catalog in one click later', async () => {
    let online = false;
    const fetchMock = vi.fn(async (url: string) =>
      online && decodeURIComponent(String(url)).includes('Grundschutz++-resolved_catalog.json')
        ? new Response(catalogText, { status: 200 })
        : new Response('', { status: 404 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderPage('en');
    const button = await readyButton();
    expect(screen.queryByTestId('missing-library-catalogs')).toBeNull();
    await user.click(button);

    expect(await screen.findByTestId('toast', {}, { timeout: 5000 })).toHaveTextContent('21 example documents added');
    expect(await ArtifactRepository.forType('systemSecurityPlan').count()).toBe(6);
    const note = await screen.findByTestId('missing-library-catalogs');
    expect(note).toHaveTextContent('Grundschutz++');
    online = true;

    await user.click(within(note).getByTestId('missing-library-catalog-import'));
    await waitFor(() => expect(screen.queryByTestId('missing-library-catalogs')).toBeNull(), { timeout: 5000 });
    expect(await ArtifactRepository.forType('catalog').count()).toBe(1);
  });

  it('offers the catalog again on the next visit', async () => {
    await useAssetsStore.getState().loadExample('merge');
    renderPage('en');
    expect(await screen.findByTestId('missing-library-catalog-import')).toBeInTheDocument();
  });
});
