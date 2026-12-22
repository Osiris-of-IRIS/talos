/**
 * The catalog page shows the controls of other standards mapped to each control, on both tabs, with a link that opens
 * the mapping filtered to that control. Decision IDs: ADR-0001, ADR-0073, ADR-0047. Covers TEST-MAPUSE-02.
 */
import { beforeEach, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { MappingDetailPage } from '@/features/mappings/MappingDetailPage';
import { ToastProvider } from '@/shared/toast';
import { CATALOG_UUID, catalogRecord, control, item, mappingRecord } from '../data/mappingFixtures';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

function open(tab: string) {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/catalogs/${CATALOG_UUID}?tab=${tab}`]}>
        <Routes>
          <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
          <Route path="/mappings/:uuid" element={<MappingDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
  return userEvent.setup();
}

async function seed() {
  const catalog = catalogRecord([]);
  catalog.artifact.groups = [{ id: 'g', title: 'Group', controls: [control('A.1', 1), control('A.2', 2)] }];
  await ArtifactRepository.forType('catalog').create(catalog);
  await ArtifactRepository.forType('mappingCollection').create(
    mappingRecord([['5.1', 'subset-of', [item('OLD.1', 1)]], ['7.7', 'equal-to', [item('OLD.9', 9)]]]),
  );
}

it('Controls tab: shows the related control and opens the mapping at it', async () => {
  await seed();
  const user = open('controls');
  const related = await screen.findByTestId('related-controls');
  expect(related).toHaveTextContent('Other standard: 5.1 (subset of this control)');
  expect(within(screen.getAllByTestId('catalog-control')[1]!).queryByTestId('related-controls')).toBeNull();
  await user.click(within(related).getByRole('link', { name: /5\.1/ }));
  expect(await screen.findByTestId('mapping-search')).toHaveValue('5.1');
  expect(await screen.findAllByTestId('mapping-row')).toHaveLength(1);
});

it('Groups tab shows it too', async () => {
  await seed();
  const user = open('grouping');
  await user.click(await screen.findByTestId('catalog-group-toggle'));
  expect(await screen.findByTestId('related-controls')).toHaveTextContent('5.1');
});
