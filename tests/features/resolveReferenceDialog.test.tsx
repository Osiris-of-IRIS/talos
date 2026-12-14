/**
 * "Resolve reference" dialog (ADR-0054 §2, PO 2026-12-14): for an unresolved or ambiguous
 * reference it offers the BSI library match (Adopt), the ambiguous candidates, picking an existing
 * document, uploading a file, or loading a URL (imported like an upload; recorded as a link when the
 * download fails, PO Q1). Every way in goes through the identity import (ADR-0043).
 * Guards (ADR-0054 §2, follow-up 2026-12-14): `exclude` keeps documents (self, cycles) out of the
 * choices; `admit` can refuse a choice (cycle, compliance gate) with a reason, nothing is bound.
 * Covers TEST-REF-04.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ResolveReferenceDialog } from '@/features/shared/references/ResolveReferenceDialog';
import type { Catalog } from '@/models/catalog';
import type { BackMatter } from '@/models/oscalBase';

// adr_refs: ["ADR-0054", "ADR-0043", "ADR-0012"]

const RFC = 'https://www.ietf.org/rfc/rfc9562';
const KERNEL_DOC_ID = '870cdae4-9c16-4e96-a357-40b02c02b34c';
const BM: BackMatter = {
  resources: [
    {
      uuid: 'res-1',
      title: 'BSI Stand der Technik Kernel',
      rlinks: [{ href: '../../../Kernel/BSI-Stand-der-Technik-Kernel-catalog.json', mediaType: 'application/oscal.catalog+json' }],
      documentIds: [{ identifier: KERNEL_DOC_ID, scheme: RFC }],
    },
  ],
};

function catalogDoc(uuid: string, title: string, documentId?: string) {
  return {
    catalog: {
      uuid,
      metadata: {
        title,
        'last-modified': '2026-12-01T00:00:00Z',
        version: '1.0.0',
        'oscal-version': '1.2.3',
        ...(documentId ? { 'document-ids': [{ scheme: RFC, identifier: documentId }] } : {}),
      },
    },
  };
}

async function seedCatalog(
  recordUuid: string,
  title: string,
  documentId?: string,
  meta: { version?: string; lastModified?: string } = {},
) {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: recordUuid,
    type: 'catalog',
    origin: 'user',
    artifact: {
      uuid: recordUuid,
      metadata: {
        title,
        version: meta.version ?? '1',
        oscalVersion: '1.2.3',
        lastModified: meta.lastModified ?? '2026-12-01T00:00:00Z',
        ...(documentId ? { documentIds: [{ scheme: RFC, identifier: documentId }] } : {}),
      },
    } as Catalog,
  });
}

function mockFetch(body: unknown, ok = true) {
  const fetchMock = vi.fn(async () =>
    ok
      ? new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response('nope', { status: 404 }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderDialog(
  href = '#res-1',
  backMatter: BackMatter | undefined = BM,
  guards: { exclude?: (r: StoredArtifact) => boolean; admit?: (r: StoredArtifact) => Promise<true | string> } = {},
) {
  const onResolved = vi.fn<(target: StoredArtifact) => void>();
  const onExternal = vi.fn<(url: string) => void>();
  const onClose = vi.fn();
  render(
    <ResolveReferenceDialog
      open
      href={href}
      backMatter={backMatter}
      targetTypes={['catalog', 'profile']}
      onResolved={onResolved}
      onExternal={onExternal}
      onClose={onClose}
      exclude={guards.exclude}
      admit={guards.admit}
    />,
  );
  return { onResolved, onExternal, onClose };
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.unstubAllGlobals());

describe('ResolveReferenceDialog', () => {
  it('summarizes what the reference names (title, document-id, link)', async () => {
    renderDialog();
    const summary = await screen.findByTestId('resolve-ref-summary');
    expect(summary).toHaveTextContent('BSI Stand der Technik Kernel');
    expect(summary).toHaveTextContent(KERNEL_DOC_ID);
    expect(summary).toHaveTextContent('BSI-Stand-der-Technik-Kernel-catalog.json');
  });

  it('offers the BSI library match; Adopt imports it and resolves the reference to the adopted record', async () => {
    mockFetch(catalogDoc('11111111-0000-4000-8000-000000000001', 'BSI Stand der Technik Kernel', KERNEL_DOC_ID));
    const { onResolved } = renderDialog();
    const suggestion = await screen.findByTestId('resolve-ref-library');
    expect(suggestion).toHaveTextContent('BSI Stand der Technik Kernel');
    await userEvent.click(screen.getByTestId('resolve-ref-adopt'));
    await waitFor(() => expect(onResolved).toHaveBeenCalledTimes(1));
    const stored = await ArtifactRepository.forType<Catalog>('catalog').getAll();
    expect(stored).toHaveLength(1);
    expect(onResolved.mock.calls[0]![0].uuid).toBe(stored[0]!.uuid);
  });

  it('shows each ambiguous candidate’s version and last-modified date, so versions can be told apart', async () => {
    await act(async () => {
      await seedCatalog('v1', 'Kernel', KERNEL_DOC_ID, { version: '2026.11', lastModified: '2026-11-03T09:00:00Z' });
      await seedCatalog('v2', 'Kernel', KERNEL_DOC_ID, { version: '2026.12', lastModified: '2026-12-08T09:00:00Z' });
    });
    renderDialog();
    const old = await screen.findByTestId('resolve-ref-candidate-meta-v1');
    expect(old).toHaveTextContent('version 2026.11');
    expect(old).toHaveTextContent('last modified');
    expect(old).toHaveTextContent('2026');
    expect(old).toHaveTextContent('3'); // day of month, whatever the date format
    expect(screen.getByTestId('resolve-ref-candidate-meta-v2')).toHaveTextContent('version 2026.12');
    expect(old.textContent).not.toBe(screen.getByTestId('resolve-ref-candidate-meta-v2').textContent);
  });

  it('lists the candidates of an ambiguous reference and resolves to the one chosen', async () => {
    await act(async () => {
      await seedCatalog('v1', 'Kernel (old)', KERNEL_DOC_ID);
      await seedCatalog('v2', 'Kernel (new)', KERNEL_DOC_ID);
    });
    const { onResolved } = renderDialog();
    await userEvent.click(await screen.findByTestId('resolve-ref-candidate-v2'));
    await waitFor(() => expect(onResolved).toHaveBeenCalled());
    expect(onResolved.mock.calls[0]![0].uuid).toBe('v2');
  });

  it('lets the user pick any existing document of the allowed types', async () => {
    await act(async () => {
      await seedCatalog('mine', 'My catalog');
    });
    const { onResolved } = renderDialog('#gone', undefined);
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('My catalog'));
    await userEvent.selectOptions(select, 'mine');
    await userEvent.click(screen.getByTestId('resolve-ref-pick-apply'));
    await waitFor(() => expect(onResolved).toHaveBeenCalled());
    expect(onResolved.mock.calls[0]![0].uuid).toBe('mine');
  });

  it('uploads a file through the identity import and resolves to it', async () => {
    const { onResolved } = renderDialog('#gone', undefined);
    const file = new File([JSON.stringify(catalogDoc('22222222-0000-4000-8000-000000000002', 'Uploaded'))], 'c.json', { type: 'application/json' });
    await userEvent.upload(await screen.findByTestId('resolve-ref-upload'), file);
    await waitFor(() => expect(onResolved).toHaveBeenCalled());
    expect(onResolved.mock.calls[0]![0].artifact).toMatchObject({ metadata: { title: 'Uploaded' } });
  });

  it('rejects an uploaded document of a type the reference cannot point to', async () => {
    const { onResolved } = renderDialog('#gone', undefined);
    const ssp = { 'system-security-plan': { uuid: '33333333-0000-4000-8000-000000000003', metadata: { title: 'x', version: '1', 'oscal-version': '1.2.3', 'last-modified': '2026-12-01T00:00:00Z' } } };
    await userEvent.upload(await screen.findByTestId('resolve-ref-upload'), new File([JSON.stringify(ssp)], 's.json'));
    await waitFor(() => expect(screen.getByTestId('resolve-ref-error')).toBeInTheDocument());
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('loads a URL like an upload (PO Q1)', async () => {
    const fetchMock = mockFetch(catalogDoc('44444444-0000-4000-8000-000000000004', 'From URL'));
    const { onResolved, onExternal } = renderDialog('#gone', undefined);
    await userEvent.type(await screen.findByTestId('resolve-ref-url'), 'https://raw.githubusercontent.com/x/y/main/c.json');
    await userEvent.click(screen.getByTestId('resolve-ref-url-load'));
    await waitFor(() => expect(onResolved).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('https://raw.githubusercontent.com/x/y/main/c.json', expect.anything());
    expect(onResolved.mock.calls[0]![0].artifact).toMatchObject({ metadata: { title: 'From URL' } });
    expect(onExternal).not.toHaveBeenCalled();
  });

  it('records the URL as a link when it cannot be loaded (PO Q1)', async () => {
    mockFetch(null, false);
    const { onResolved, onExternal } = renderDialog('#gone', undefined);
    await userEvent.type(await screen.findByTestId('resolve-ref-url'), 'https://example.org/c.json');
    await userEvent.click(screen.getByTestId('resolve-ref-url-load'));
    await waitFor(() => expect(onExternal).toHaveBeenCalledWith('https://example.org/c.json'));
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('exclude keeps documents out of the pick list and the ambiguous candidates', async () => {
    await act(async () => {
      await seedCatalog('v1', 'Kernel (old)', KERNEL_DOC_ID);
      await seedCatalog('v2', 'Kernel (new)', KERNEL_DOC_ID);
    });
    renderDialog('#res-1', BM, { exclude: (r) => r.uuid === 'v1' });
    // With v1 excluded only v2 matches: no longer ambiguous, so no candidate list.
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('Kernel (new)'));
    expect(select).not.toHaveTextContent('Kernel (old)');
    expect(screen.queryByTestId('resolve-ref-candidate-v1')).not.toBeInTheDocument();
  });

  it('admit can refuse a choice with a reason; nothing is bound', async () => {
    await act(async () => {
      await seedCatalog('mine', 'My catalog');
    });
    const { onResolved } = renderDialog('#gone', undefined, { admit: async () => 'That would create a cycle.' });
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('My catalog'));
    await userEvent.selectOptions(select, 'mine');
    await userEvent.click(screen.getByTestId('resolve-ref-pick-apply'));
    expect(await screen.findByTestId('resolve-ref-error')).toHaveTextContent('That would create a cycle.');
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('a refused URL import is reported, not recorded as a link', async () => {
    mockFetch(catalogDoc('55555555-0000-4000-8000-000000000005', 'Blocked'));
    const { onResolved, onExternal } = renderDialog('#gone', undefined, { admit: async () => 'Blocked by the gate.' });
    await userEvent.type(await screen.findByTestId('resolve-ref-url'), 'https://example.org/b.json');
    await userEvent.click(screen.getByTestId('resolve-ref-url-load'));
    expect(await screen.findByTestId('resolve-ref-error')).toHaveTextContent('Blocked by the gate.');
    expect(onResolved).not.toHaveBeenCalled();
    expect(onExternal).not.toHaveBeenCalled();
  });
});
