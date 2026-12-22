/**
 * BSI's taxonomy on the catalog read page (ADR-0070): the catalog's and its groups' paths, filter over
 * three levels, groups without a mapping. Covers TEST-TAX-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetTaxonomyForTests } from '@/data/taxonomyLoader';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import type { Catalog } from '@/models/catalog';

// adr_refs: ["ADR-0070"]

const uuid = '1d2e3f40-5a6b-4c7d-8e9f-0a1b2c3d4e60';
const catalog = (identifier?: string): Catalog => ({
  uuid,
  metadata: { title: 'T', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z', ...(identifier ? { documentIds: [{ identifier }] } : {}) },
  groups: [
    { id: '_8c802b3e-567c-4dd2-a7d0-c915659deb57', title: 'Personal' },
    { id: '_f479aa5a-6dd9-4b9b-973e-8c4f85b074ed', title: 'Detektion', groups: [{ id: 'sub', title: 'Untergruppe' }] },
    { id: '_e11d2135-134a-431a-aefa-b3dcccebb9be', title: 'Rahmenwerk' },
  ],
});

async function open(identifier?: string) {
  await ArtifactRepository.forType<Catalog>('catalog').create({ uuid, type: 'catalog', origin: 'user', artifact: catalog(identifier) });
  render(
    <MemoryRouter initialEntries={[`/catalogs/${uuid}?tab=grouping`]}>
      <Routes>
        <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findAllByTestId('catalog-group');
}
const titles = () => screen.getAllByTestId('catalog-group').map((g) => /Personal|Detektion|Rahmenwerk/.exec(g.textContent!)![0]);

describe('catalog groups', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    _resetTaxonomyForTests();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
  });

  it('shows the paths of the catalog and of an opened group, and which group has none', async () => {
    const user = userEvent.setup();
    await open('ebe77c16-3ddc-42ce-8d53-eff5b6e23334');
    expect(await screen.findByTestId('catalog-taxonomy')).toHaveTextContent('Monitoring & Observability');
    const [, detection, framework] = screen.getAllByTestId('catalog-group');
    expect(within(detection!).getByTestId('group-taxonomy-l1')).toHaveTextContent('Detect');
    expect(within(framework!).getByTestId('group-taxonomy-none')).toBeInTheDocument();
    await user.click(within(detection!).getByTestId('catalog-group-toggle'));
    expect(within(detection!).getAllByTestId('taxonomy-path')).toHaveLength(18);
    // Subgroups are not mapped by BSI: no note on them.
    expect(within(detection!).queryByTestId('group-taxonomy-none')).not.toBeInTheDocument();
  });

  it('filters the groups level by level, says how many have no mapping, and resets', async () => {
    const user = userEvent.setup();
    await open('ebe77c16-3ddc-42ce-8d53-eff5b6e23334');
    await user.selectOptions(await screen.findByTestId('taxonomy-l1'), 'Detect');
    expect(titles()).toEqual(['Detektion']);
    expect(screen.getByTestId('taxonomy-unmapped')).toHaveTextContent('1');
    await user.selectOptions(screen.getByTestId('taxonomy-l2'), 'Security Operations');
    expect(titles()).toEqual(['Detektion']);
    // A new first level drops the levels below it.
    await user.selectOptions(screen.getByTestId('taxonomy-l1'), 'Govern');
    expect(screen.getByTestId('taxonomy-l2')).toHaveValue('');
    await user.selectOptions(screen.getByTestId('taxonomy-l1'), '');
    expect(titles()).toEqual(['Personal', 'Detektion', 'Rahmenwerk']);
    expect(screen.queryByTestId('taxonomy-unmapped')).not.toBeInTheDocument();
  });

  it('a catalog BSI does not map looks as before', async () => {
    await open();
    expect(screen.queryByTestId('taxonomy-l1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('group-taxonomy-none')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
