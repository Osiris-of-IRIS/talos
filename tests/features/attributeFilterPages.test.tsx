/**
 * The filter by BSI's attributes on the read pages of catalogs and profiles: in the address of a catalog, over all imports of
 * a profile, with ids nobody knows. Decision IDs: ADR-0001, ADR-0097, ADR-0038, ADR-0047. Covers TEST-ATTR-03.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import fixture from '../data/catalog-bsi-attributes.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import type { Catalog } from '@/models/catalog';
import type { Profile, ProfileImport } from '@/models/profile';

// adr_refs: ["ADR-0097"]

vi.mock('@/data/threatCatalogLoader', () => ({
  loadThreatCatalog: vi.fn(async () => ({ rows: [{ id: 'G 0.18', title: 'Fehlplanung', definition: '', uuid: '' }], fromCache: false })),
}));

const { uuid, groups } = fixture.catalog;
const metadata = { title: fixture.catalog.metadata.title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-24T10:00:00Z' };
const profileUuid = 'aaaaaaaa-0000-4000-8000-000000000097';
const resource = 'bbbbbbbb-0000-4000-8000-000000000097';

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await ArtifactRepository.forType<Catalog>('catalog').create({ uuid, type: 'catalog', origin: 'user', artifact: { uuid, metadata, groups } as unknown as Catalog });
});

const Address = () => <output data-testid="address">{useLocation().search}</output>;
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
        <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );
}
const titles = (testId: string) => screen.queryAllByTestId(testId).map((row) => within(row).queryByTestId('control-headline')?.textContent ?? row.textContent!.trim());
const option = (name: RegExp) => screen.getByRole('checkbox', { name });

describe('catalog', () => {
  it('narrows its controls, together with the search, and keeps the filter in the address', async () => {
    const user = userEvent.setup();
    open(`/catalogs/${uuid}?tab=controls`);
    await screen.findAllByTestId('catalog-control');
    await user.click(option(/^Normal/));
    expect(titles('catalog-control')).toHaveLength(3);
    expect(screen.getByTestId('catalog-controls-shown')).toHaveTextContent('3 of 5');
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=controls&securityLevel=normal-SdT');
    await user.type(screen.getByTestId('catalog-control-filter'), 'spare');
    expect(titles('catalog-control')).toEqual([expect.stringContaining('Keep spare parts')]);
    await user.click(screen.getByTestId('attribute-filter-reset'));
    expect(screen.getByTestId('address')).toHaveTextContent(/^\?tab=controls$/);
  });

  it('opens with the filter of its address and names the chosen threat', async () => {
    open(`/catalogs/${uuid}?tab=controls&threats=G+0.18`);
    expect(await screen.findAllByTestId('catalog-control')).toHaveLength(2);
    expect(screen.getByTestId('attribute-threats-toggle')).toHaveTextContent('G 0.18');
  });

  it('says that nothing fits a threat the catalog does not know, and lets one take it back', async () => {
    const user = userEvent.setup();
    open(`/catalogs/${uuid}?tab=controls&threats=G+9.99`);
    expect(await screen.findByTestId('catalog-controls-empty')).toBeInTheDocument();
    await user.click(screen.getByTestId('attribute-threats-toggle'));
    await user.click(option(/G 9\.99.*\(0\)/));
    expect(titles('catalog-control')).toHaveLength(5);
  });
});

it('a catalog without any of the attributes hides nothing without a way back', async () => {
  const user = userEvent.setup();
  const plain = 'dddddddd-0000-4000-8000-000000000097';
  const artifact = { uuid: plain, metadata, controls: [{ id: 'X.1', title: 'Plain' }] } as unknown as Catalog;
  await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: plain, type: 'catalog', origin: 'user', artifact });
  open(`/catalogs/${plain}?tab=controls&threats=G+0.18`);
  await screen.findByTestId('catalog-controls-empty');
  await user.click(screen.getByTestId('attribute-filter-reset'));
  expect(titles('catalog-control')).toHaveLength(1);
  expect(screen.queryByTestId('attribute-filter')).not.toBeInTheDocument();
});

describe('profile', () => {
  async function openProfile(imports: Partial<ProfileImport>[]) {
    const artifact = {
      uuid: profileUuid,
      metadata: { ...metadata, title: 'P' },
      imports: imports.map((i) => ({ href: `#${resource}`, ...i })),
      backMatter: { resources: [{ uuid: resource, title: metadata.title, documentIds: [{ identifier: uuid }] }] },
    } as Profile;
    await ArtifactRepository.forType<Profile>('profile').create({ uuid: profileUuid, type: 'profile', origin: 'user', artifact });
    open(`/profiles/${profileUuid}?tab=imports`);
    await screen.findByTestId('attribute-filter');
  }

  it('narrows the controls of all imports, also excluded ones', async () => {
    const user = userEvent.setup();
    await openProfile([
      { includeAll: {}, excludeControls: [{ withIds: ['T.3', 'T.5'] }] },
      { includeControls: [{ withIds: ['T.1', 'T.5'] }] },
    ]);
    expect(option(/^Normal/)).toHaveAccessibleName('Normal (3)');
    await user.click(option(/^Normal/));
    expect(titles('profile-detail-include-control').map((s) => s.split(' ')[0])).toHaveLength(3);
    expect(titles('profile-detail-exclude-control')).toEqual([expect.stringContaining('Keep spare parts')]);
  });

  it('counts an id nobody knows as a control without a value', async () => {
    const user = userEvent.setup();
    await openProfile([{ includeControls: [{ withIds: ['T.1', 'GONE.1'] }] }]);
    await user.click(option(/^Normal/));
    expect(titles('profile-detail-include-control')).toHaveLength(1);
    const note = screen.getByTestId('attribute-filter-unassigned');
    expect(note).toHaveTextContent('1');
    await user.click(within(note).getByRole('checkbox'));
    expect(titles('profile-detail-include-control')).toEqual([expect.stringContaining('Name a person'), expect.stringContaining('GONE.1')]);
  });
});
