/**
 * "A newer version is published" in the UI, and the read-only document identity line
 * (todo "Keep the document-id when adopting, and detect new versions", PO 2026-12-13).
 * Uses the bundled library index (Grundschutz++). Decision IDs: ADR-0001, ADR-0012,
 * ADR-0043, ADR-0046. Covers TEST-PUBVER-02.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { getLibraryManifest, type LibraryManifestEntry } from '@/data/libraryLoader';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';

const adoptEntry = vi.fn<(entry: LibraryManifestEntry) => Promise<void>>(async () => {});
vi.mock('@/features/library/useLibraryAdopt', () => ({
  useLibraryAdopt: () => ({ adoptEntry, dialog: null, busy: false }),
}));

const { CatalogsListPage } = await import('@/features/catalogs/CatalogsListPage');
const { useCatalogsStore } = await import('@/features/catalogs/store');
const { ProfileDetailPage } = await import('@/features/profiles/ProfileDetailPage');
const { LibraryPage } = await import('@/features/library/LibraryPage');
const { useLibraryStore } = await import('@/features/library/store');

const GS_ID = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';
const RFC9562 = 'https://www.ietf.org/rfc/rfc9562';
const gsCatalogEntry = getLibraryManifest().entries.find((e) => e.path.endsWith('Grundschutz++-resolved_catalog.json'))!;
const gsProfileEntry = getLibraryManifest().entries.find((e) => e.path.endsWith('Grundschutz++-profile.json'))!;

function metadata(lastModified: string, version = '2026-11-19T08:31:48.012242+00:00') {
  return {
    title: 'Grundschutz++',
    version,
    oscalVersion: '1.2.3',
    lastModified,
    documentIds: [{ scheme: RFC9562, identifier: GS_ID }],
  };
}

async function seedCatalog(meta = metadata('2026-11-19T08:31:52Z')) {
  const uuid = '11111111-0000-4000-8000-000000000001';
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid,
    type: 'catalog',
    origin: 'user',
    artifact: { uuid, metadata: meta, controls: [{ id: 'GC.1.1', title: 'x' }] } as Catalog,
    identity: { libraryPath: gsCatalogEntry.path },
  });
  return uuid;
}

async function seedProfile(meta = metadata('2026-11-19T08:31:48.012232+00:00')) {
  const uuid = '22222222-0000-4000-8000-000000000002';
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid,
    type: 'profile',
    origin: 'user',
    artifact: { uuid, metadata: meta, imports: [] } as unknown as Profile,
  });
  return uuid;
}

function wrap(ui: React.ReactNode, path = '/') {
  return render(
    <I18nProvider language="en">
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  adoptEntry.mockClear();
  // The list store is module state: without a reset the next test can see the previous test's
  // catalog before its own reload lands (flaky under load).
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [], selected: new Set() });
});

describe('catalog list', () => {
  it('badges a copy that is older than the published library version', async () => {
    await seedCatalog();
    wrap(<CatalogsListPage />);
    const badge = await screen.findByTestId('published-version');
    expect(badge).toHaveTextContent('newer version published');
    // From the bundled index, so an index refresh does not break the test.
    const published = new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(gsCatalogEntry.lastModified!));
    expect(badge).toHaveTextContent(published);
  });

  it('no badge when the copy is the published version', async () => {
    await seedCatalog(metadata(gsCatalogEntry.lastModified!, gsCatalogEntry.version));
    wrap(<CatalogsListPage />);
    await screen.findByTestId('catalog-item');
    expect(screen.queryByTestId('published-version')).toBeNull();
  });
});

describe('profile detail page', () => {
  function renderDetail(uuid: string) {
    return wrap(
      <Routes>
        <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
      </Routes>,
      `/profiles/${uuid}`,
    );
  }

  it('shows the note with an update button that adopts the matching library entry', async () => {
    const uuid = await seedProfile();
    renderDetail(uuid);
    const note = await screen.findByTestId('published-version');
    expect(note).toHaveTextContent('A newer version of this document is published in the BSI library');
    await userEvent.setup().click(within(note).getByTestId('published-version-update'));
    expect(adoptEntry).toHaveBeenCalledWith(gsProfileEntry);
  });

  it('shows version and last change below the title, the document-id in the Metadata tab (ADR-0078)', async () => {
    const uuid = await seedProfile();
    renderDetail(uuid);
    const line = await screen.findByTestId('document-identity');
    expect(line).not.toHaveTextContent(GS_ID);
    expect(screen.getByTestId('metadata-document-ids')).toHaveTextContent(GS_ID);
    expect(line).toHaveTextContent('version 2026-11-19T08:31:48.012242+00:00');
    expect(line).toHaveTextContent('last modified Nov 19, 2026');
  });
});

describe('library page', () => {
  beforeEach(() => {
    useLibraryStore.setState({ items: [gsCatalogEntry, gsProfileEntry], categories: new Set(), busyPath: null });
  });

  it('marks entries that are in the workspace, and says when they are newer than the copy', async () => {
    await seedCatalog(metadata(gsCatalogEntry.lastModified!, gsCatalogEntry.version));
    await seedProfile();
    wrap(<LibraryPage />);
    const [catalogStatus, profileStatus] = await Promise.all([
      screen.findByTestId(`library-workspace-status-${gsCatalogEntry.path}`),
      screen.findByTestId(`library-workspace-status-${gsProfileEntry.path}`),
    ]);
    expect(catalogStatus).toHaveTextContent('in your workspace');
    expect(profileStatus).toHaveTextContent('newer than your copy');
  });

  it('no status for an entry that is not in the workspace', async () => {
    wrap(<LibraryPage />);
    await screen.findAllByTestId('library-item');
    expect(screen.queryByTestId(`library-workspace-status-${gsCatalogEntry.path}`)).toBeNull();
  });
});
