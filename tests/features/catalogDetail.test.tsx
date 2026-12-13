/**
 * Catalog read page (ADR-0047 §5, amends ADR-0008): opened from the catalog list; tabs
 * Metadata · Groups · Controls · Back-Matter; group tree with nested groups and enhancements; flat,
 * filterable control list (ADR-0038); viewer hand-off stays in the header.
 * Decision IDs: ADR-0047, ADR-0008, ADR-0016, ADR-0038. Covers TEST-CATDETAIL-01.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { CatalogsListPage } from '@/features/catalogs/CatalogsListPage';
import { ToastProvider } from '@/shared/toast';
import type { Catalog } from '@/models/catalog';

const catalogUuid = '1d2e3f40-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

const catalog: Catalog = {
  uuid: catalogUuid,
  metadata: {
    title: 'Tab Catalog',
    version: '2.0.0',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T10:00:00Z',
    props: [{ name: 'language', value: 'en', ns: 'https://bsi.bund.de/ns/sdt' }],
    remarks: 'Catalog **remarks**',
  },
  groups: [
    {
      id: 'grp-a',
      title: 'Access Control',
      controls: [
        {
          id: 'ac-1',
          title: 'Policy and Procedures',
          controls: [{ id: 'ac-1.1', title: 'Policy Enhancement' }],
        },
      ],
      groups: [
        {
          id: 'grp-a1',
          title: 'Remote Access',
          controls: [{ id: 'ac-17', title: 'Remote Access Control' }],
        },
      ],
    },
  ],
  controls: [{ id: 'top-1', title: 'Top-level Control' }],
  backMatter: {
    resources: [
      {
        uuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        title: 'Reference doc',
        rlinks: [{ href: 'https://example.org/ref.pdf' }],
      },
    ],
  },
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

async function seed() {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: catalogUuid,
    type: 'catalog',
    origin: 'user',
    artifact: catalog,
  });
}

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/catalogs" element={<CatalogsListPage />} />
          <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('catalog read page', () => {
  it('is opened from the catalog list by its title', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt('/catalogs');
    await user.click(await screen.findByRole('link', { name: 'Tab Catalog' }));
    expect(await screen.findByTestId('catalog-detail')).toBeInTheDocument();
  });

  it('shows the tabs in order, opens on Metadata, and keeps the viewer hand-off in the header', async () => {
    await seed();
    renderAt(`/catalogs/${catalogUuid}`);
    await screen.findByTestId('catalog-detail');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      expect.stringMatching(/Metadat/),
      expect.stringMatching(/\(1\)$/),
      expect.stringMatching(/\(4\)$/),
      expect.stringMatching(/\(1\)$/),
    ]);
    expect(screen.getByTestId('tab-metadata')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('metadata-view')).toBeVisible();
    expect(screen.getByTestId('metadata-language')).toHaveTextContent('en');
    expect(screen.getByTestId('catalog-viewer-link')).toHaveAttribute('target', '_blank');
    expect(screen.queryByTestId('artifact-edit')).toBeNull();
  });

  it('Groups shows the collapsed tree; expanding reveals controls, enhancements and sub-groups', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/catalogs/${catalogUuid}?tab=grouping`);
    const panel = await screen.findByTestId('tabpanel-grouping');
    const group = within(panel).getByTestId('catalog-group');
    expect(within(group).queryByText(/Policy and Procedures/)).toBeNull();
    await user.click(within(group).getByTestId('catalog-group-toggle'));
    expect(within(group).getByText(/Policy and Procedures/)).toBeInTheDocument();
    expect(within(group).getByText(/Policy Enhancement/)).toBeInTheDocument();
    expect(within(group).getAllByTestId('catalog-group')).toHaveLength(1); // the nested sub-group
  });

  it('Controls lists every control flat and filters by text', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/catalogs/${catalogUuid}?tab=controls`);
    const panel = await screen.findByTestId('tabpanel-controls');
    expect(within(panel).getAllByTestId('catalog-control')).toHaveLength(4);
    await user.type(within(panel).getByTestId('catalog-control-filter'), 'remote');
    expect(within(panel).getAllByTestId('catalog-control')).toHaveLength(1);
    await user.clear(within(panel).getByTestId('catalog-control-filter'));
    await user.type(within(panel).getByTestId('catalog-control-filter'), 'zzz');
    expect(within(panel).queryAllByTestId('catalog-control')).toHaveLength(0);
    expect(within(panel).getByTestId('catalog-controls-empty')).toBeInTheDocument();
  });

  it('Back-Matter lists the resource with its rlink', async () => {
    await seed();
    renderAt(`/catalogs/${catalogUuid}?tab=back-matter`);
    const panel = await screen.findByTestId('tabpanel-back-matter');
    expect(within(panel).getByText('Reference doc')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /ref\.pdf/ })).toHaveAttribute(
      'href',
      'https://example.org/ref.pdf',
    );
  });

  it('shows not found for an unknown uuid', async () => {
    renderAt('/catalogs/00000000-0000-4000-8000-000000000000');
    expect(await screen.findByTestId('artifact-not-found')).toBeInTheDocument();
  });
});
