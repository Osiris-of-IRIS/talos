/**
 * The "Resolve reference" dialog on artifact pages (ADR-0054 §2/§3, PO Q2 2026-12-14): an
 * unresolved profile import or SSP import-profile gets a "Resolve…" button; the document the user
 * chooses is remembered in the reference itself (its document-id added to the back-matter resource,
 * original links kept, last-modified updated), so it also resolves outside TALOS.
 * The profile's own import guard applies: itself and profiles importing it are not offered.
 * Covers TEST-REF-05.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';

// adr_refs: ["ADR-0054", "ADR-0032", "ADR-0040"]

const RFC = 'https://www.ietf.org/rfc/rfc9562';
const CATALOG = 'cccccccc-5555-4555-8555-555555555555';
const PROFILE = 'aaaaaaaa-5555-4555-8555-555555555555';
const SSP = 'eeeeeeee-5555-4555-8555-555555555555';
const RES = 'abababab-5555-4555-8555-555555555555';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

async function seedCatalog() {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: CATALOG,
    type: 'catalog',
    origin: 'user',
    artifact: {
      uuid: CATALOG,
      metadata: {
        title: 'Our catalog',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-01T00:00:00Z',
        documentIds: [{ scheme: RFC, identifier: 'doc-catalog' }],
      },
      controls: [{ id: 'X.1', title: 'Do X' }],
    } as Catalog,
  });
}

async function seedProfile(href = `#${RES}`, title = 'Something not in this workspace') {
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid: PROFILE,
    type: 'profile',
    origin: 'user',
    artifact: {
      uuid: PROFILE,
      metadata: { title: 'Tailored', version: '1', oscalVersion: '1.2.3', lastModified: '2020-01-01T00:00:00Z', documentIds: [{ scheme: RFC, identifier: 'doc-profile' }] },
      imports: [{ href, includeAll: {} }],
      backMatter: { resources: [{ uuid: RES, title, rlinks: [{ href: 'somewhere/catalog.json' }] }] },
    },
  });
}

describe('Resolve… on the profile page', () => {
  it('binds an unresolved import to the picked catalog and remembers it in the profile', async () => {
    await act(async () => {
      await seedCatalog();
      await seedProfile();
    });
    render(
      <MemoryRouter initialEntries={[`/profiles/${PROFILE}`]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByTestId('tab-imports'));
    await userEvent.click(await screen.findByTestId('profile-detail-import-resolve'));
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('Our catalog'));
    await userEvent.selectOptions(select, CATALOG);
    await userEvent.click(screen.getByTestId('resolve-ref-pick-apply'));

    await waitFor(() => expect(screen.queryByTestId('profile-detail-import-unresolved')).not.toBeInTheDocument());
    expect(screen.getByText('Our catalog')).toBeInTheDocument();

    const stored = (await ArtifactRepository.forType<Profile>('profile').get(PROFILE))!.artifact;
    expect(stored.imports[0]!.href).toBe(`#${RES}`);
    expect(stored.backMatter!.resources![0]).toMatchObject({
      title: 'Something not in this workspace',
      rlinks: [{ href: 'somewhere/catalog.json' }],
      documentIds: [{ scheme: RFC, identifier: 'doc-catalog' }],
    });
    expect(stored.metadata.lastModified).not.toBe('2020-01-01T00:00:00Z');
  });

  it('shows no Resolve… button for an import that resolves', async () => {
    await act(async () => {
      await seedCatalog();
      await seedProfile(`#${RES}`, 'Our catalog');
    });
    render(
      <MemoryRouter initialEntries={[`/profiles/${PROFILE}`]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByTestId('tab-imports'));
    await waitFor(() => expect(screen.getByText('Our catalog')).toBeInTheDocument());
    expect(screen.queryByTestId('profile-detail-import-resolve')).not.toBeInTheDocument();
  });
});

describe('Resolve… on the profile page — guards (ADR-0054 §2 follow-up)', () => {
  it('does not offer the profile itself or a profile that imports it (cycle)', async () => {
    await act(async () => {
      await seedCatalog();
      await seedProfile();
      await ArtifactRepository.forType<Profile>('profile').create({
        uuid: 'bbbbbbbb-5555-4555-8555-555555555555',
        type: 'profile',
        origin: 'user',
        artifact: {
          uuid: 'bbbbbbbb-5555-4555-8555-555555555555',
          metadata: { title: 'Imports Tailored', version: '1', oscalVersion: '1.2.3' },
          imports: [{ href: `#${PROFILE}`, includeAll: {} }],
        },
      });
    });
    render(
      <MemoryRouter initialEntries={[`/profiles/${PROFILE}`]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByTestId('tab-imports'));
    await userEvent.click(await screen.findByTestId('profile-detail-import-resolve'));
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('Our catalog'));
    expect(select).not.toHaveTextContent('Tailored (');
    expect(select).not.toHaveTextContent('Imports Tailored');
  });
});

describe('Resolve… on the SSP page', () => {
  it('binds an unresolved import-profile to the picked profile', async () => {
    await act(async () => {
      await seedCatalog();
      await seedProfile(`#${RES}`, 'Our catalog');
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
        uuid: SSP,
        type: 'systemSecurityPlan',
        origin: 'user',
        artifact: {
          uuid: SSP,
          metadata: { title: 'System', version: '1', oscalVersion: '1.2.3', lastModified: '2020-01-01T00:00:00Z' },
          importProfile: { href: 'profile.json' },
          systemCharacteristics: { systemIds: [{ id: SSP }], systemName: 'System', description: '', status: { state: 'operational' } },
          systemImplementation: { components: [] },
          controlImplementation: { description: '', implementedRequirements: [] },
        } as unknown as SystemSecurityPlan,
      });
    });
    render(
      <MemoryRouter initialEntries={[`/ssps/${SSP}`]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByTestId('tab-import-profile'));
    await userEvent.click(await screen.findByTestId('ssp-import-profile-resolve'));
    const select = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(select).toHaveTextContent('Tailored'));
    expect(select).not.toHaveTextContent('Our catalog'); // an SSP imports profiles only
    await userEvent.selectOptions(select, PROFILE);
    await userEvent.click(screen.getByTestId('resolve-ref-pick-apply'));

    await waitFor(async () => {
      const stored = (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(SSP))!.artifact;
      const res = stored.backMatter?.resources?.find((r) => `#${r.uuid}` === stored.importProfile.href);
      expect(res).toMatchObject({ documentIds: [{ scheme: RFC, identifier: 'doc-profile' }], rlinks: [{ href: 'profile.json' }] });
    });
    await waitFor(() => expect(screen.queryByTestId('ssp-import-profile-resolve')).not.toBeInTheDocument());
  });
});
