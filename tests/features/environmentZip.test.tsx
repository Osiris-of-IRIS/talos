/**
 * The environment on the assets page (ADR-0081 §5–§6): loading the example brings BSI's documents along, failures can be
 * tried again, and the whole environment is saved and loaded as one zip.
 * Decision IDs: ADR-0001, ADR-0081, ADR-0063. Covers TEST-ENV-03.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { buildEnvironmentZip } from '@/data/environment';
import * as libraryDocuments from '@/data/libraryDocuments';
import * as fileIo from '@/data/fileIo';
import { AssetsListPage } from '@/features/assets/AssetsListPage';
import { useAssetsStore } from '@/features/assets/store';
import { useEnvironmentStore } from '@/features/assets/environmentStore';
import { ToastProvider } from '@/shared/toast';

const data = (name: string) => readFileSync(join(process.cwd(), 'tests/data', name), 'utf8');
const FILES: Record<string, string> = {
  'Grundschutz++-resolved_catalog.json': data('bsi/grundschutz-plusplus-community-institute-excerpt.json'),
  'Passwortrichtlinie-component_definition.json': data('bsi/passwortrichtlinie-component_definition.json'),
  'ISO27001-AnnexA-to-GS++-mapping_collection.json': data('bsi/iso27001-mapping-excerpt.json'),
  'ITGS-to-GS++-mapping_collection.json': data('mapping-collection-minimal.json'),
};
const online = () =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const name = Object.keys(FILES).find((n) => decodeURIComponent(String(url)).endsWith(n));
    return name ? new Response(FILES[name]) : new Response('', { status: 404 });
  });
const count = (type: 'catalog' | 'componentDefinition' | 'mappingCollection' | 'systemSecurityPlan') => ArtifactRepository.forType(type).count();
const open = () =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <AssetsListPage />
      </MemoryRouter>
    </ToastProvider>,
  );
const click = async (id: string) => {
  const button = await screen.findByTestId(id);
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.setup().click(button);
};

beforeEach(() => {
  vi.restoreAllMocks();
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({ assets: [], assetTypes: [], loading: false, error: null, warnings: [], selected: new Set() });
  useEnvironmentStore.setState(useEnvironmentStore.getInitialState());
});

describe('the example', () => {
  it('brings the four documents of the BSI library along', async () => {
    online();
    open();
    await click('assets-load-example');
    await waitFor(() => expect(screen.getByTestId('environment-status')).toHaveTextContent('4 documents from the BSI library are ready'), { timeout: 5000 });
    expect([await count('catalog'), await count('componentDefinition'), await count('mappingCollection')]).toEqual([1, 1, 2]);
    expect(screen.queryByTestId('missing-library-catalogs')).not.toBeInTheDocument();
  });

  it('is there without a network; what is missing is named and can be tried again', async () => {
    open();
    await click('assets-load-example');
    const retry = await screen.findByTestId('environment-retry', {}, { timeout: 10000 });
    expect(await count('systemSecurityPlan')).toBe(6);
    expect(screen.getByTestId('environment-status')).toHaveTextContent('Passwortrichtlinie');
    online();
    await userEvent.setup().click(retry);
    await waitFor(() => expect(screen.getByTestId('environment-status')).toHaveTextContent('4 documents from the BSI library are ready'), { timeout: 5000 });
    expect(await count('catalog')).toBe(1);
  }, 20000);

  it('does not hang when loading breaks off', async () => {
    vi.spyOn(libraryDocuments, 'loadLibraryDocuments').mockRejectedValue(new Error('chunk is gone'));
    await useEnvironmentStore.getState().loadExample('merge');
    await waitFor(() => expect(useEnvironmentStore.getState()).toMatchObject({ phase: 'idle' }));
    expect(useEnvironmentStore.getState().results.map((r) => r.outcome)).toEqual(['failed', 'failed', 'failed', 'failed']);
  });
});

describe('the zip', () => {
  it('is saved from the page', async () => {
    const download = vi.spyOn(fileIo, 'downloadBlob').mockImplementation(() => {});
    open();
    await click('environment-save');
    await waitFor(() => expect(download).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^talos-environment-\d{4}-\d\d-\d\d\.zip$/)));
  });

  it('is loaded from the page, with its library documents', async () => {
    online();
    open();
    await click('assets-load-example');
    await waitFor(async () => expect(await count('mappingCollection')).toBe(2), { timeout: 5000 });
    const { bytes, counts } = await buildEnvironmentZip();
    expect(counts).toMatchObject({ documents: 21, library: 4 });
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    await userEvent.setup().upload(screen.getByTestId('environment-load-input'), new File([bytes], 'mine.zip', { type: 'application/zip' }));
    await waitFor(async () => expect([await count('systemSecurityPlan'), await count('mappingCollection')]).toEqual([6, 2]), { timeout: 5000 });
  }, 15000);

  it('says why a file is refused', async () => {
    open();
    await userEvent.setup({ applyAccept: false }).upload(await screen.findByTestId('environment-load-input'), new File(['x'], 'mine.zip'));
    expect(await screen.findByText(/mine\.zip.*not a zip file/)).toBeInTheDocument();
  });
});
