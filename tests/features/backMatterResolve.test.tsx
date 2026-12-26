/**
 * "Resolve…" for a back-matter entry that several documents fit (ADR-0111 §1): the choice is saved and leads to the document; the checks
 * of a reference apply; read-only documents offer nothing. Decision IDs: ADR-0001, ADR-0111, ADR-0040, ADR-0067. Covers TEST-BACKMATTER-03.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests, type Origin } from '@/data/db';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { createBlankProfile } from '@/features/profiles/blank';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { createBlankSsp } from '@/features/ssps/blank';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import type { Catalog } from '@/models/catalog';
import type { OscalArtifact, OscalArtifactType, Resource } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import { en } from '../resolvedTexts';
import { ToastProvider } from '@/shared/toast';

const CATALOG = 'c1c1c1c1-0000-4000-8000-000000000001';
const SHARED = 'd1d1d1d1-0000-4000-8000-000000000001';
const ENTRY = 'e1e1e1e1-0000-4000-8000-000000000001';
const entry = (over: Partial<Resource> = {}): Resource => ({ uuid: ENTRY, title: 'Baseline', documentIds: [{ identifier: SHARED }], ...over });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const store = (type: OscalArtifactType, artifact: OscalArtifact, origin: Origin = 'user') => ArtifactRepository.forType(type).create({ uuid: artifact.uuid, type, origin, artifact });
const catalog = (resources: Resource[] = []) =>
  ({ uuid: CATALOG, metadata: { title: 'Catalog', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z' }, controls: [{ id: 'A.1', title: 'A' }], ...(resources.length > 0 ? { backMatter: { resources } } : {}) }) as unknown as Catalog;

async function profile(title: string, over: Partial<Profile> = {}) {
  const p = createBlankProfile();
  const artifact = { ...p, metadata: { ...p.metadata, title, documentIds: [{ identifier: SHARED }] }, imports: [{ href: `#${CATALOG}`, includeAll: {} }], ...over } as Profile;
  await store('profile', artifact);
  return artifact.uuid;
}
function openPage(path: string) {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`${path}?tab=back-matter`]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
          <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}
async function sspWith(used: boolean) {
  const ssp = createBlankSsp();
  await store('systemSecurityPlan', { ...ssp, importProfile: { href: used ? `#${ENTRY}` : '' }, backMatter: { resources: [entry()] } } as OscalArtifact);
  return ssp.uuid;
}
const pick = async (title: string) => {
  const user = userEvent.setup();
  await user.click(await screen.findByTestId('back-matter-resolve'));
  const list = await screen.findByTestId('resolve-ref-ambiguous');
  await user.click(within(within(list).getByText(new RegExp(title)).closest('li')!).getByRole('button'));
};

describe('Resolve… in the back-matter (TEST-BACKMATTER-03)', () => {
  it('says that several fit; the choice is saved and leads to the document', async () => {
    await store('catalog', catalog());
    await profile('Version 1');
    const second = await profile('Version 2');
    const ssp = await sspWith(true);
    openPage(`/ssps/${ssp}`);
    expect(await screen.findByTestId('back-matter-several')).toHaveTextContent('2 documents');
    await pick('Version 2');
    expect(within(await screen.findByTestId('back-matter-document')).getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', `/profiles/${second}`);
    expect(screen.queryByTestId('back-matter-several')).toBeNull();
    const saved = (await ArtifactRepository.forType<OscalArtifact>('systemSecurityPlan').get(ssp))!.artifact;
    expect(JSON.stringify(saved.backMatter)).toContain(second);
  });

  it('refuses a document the reference may not use, as elsewhere (ADR-0040)', async () => {
    await store('catalog', catalog());
    await profile('Good');
    await profile('Broken', { imports: [] });
    const ssp = await sspWith(true);
    openPage(`/ssps/${ssp}`);
    await pick('Broken');
    expect(await screen.findByText(en.resolve_ref_blocked!)).toBeInTheDocument();
    expect(screen.queryByTestId('back-matter-document')).toBeNull();
  });

  it('never offers a profile that would import itself', async () => {
    const own = createBlankProfile().uuid;
    await store('catalog', catalog());
    await profile('Fits 1');
    await profile('Fits 2');
    await profile('Imports it', { imports: [{ href: `#${own}`, includeAll: {} }] } as Partial<Profile>);
    const p = createBlankProfile();
    await store('profile', { ...p, uuid: own, imports: [{ href: `#${ENTRY}`, includeAll: {} }], backMatter: { resources: [entry()] } } as OscalArtifact);
    openPage(`/profiles/${own}`);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('back-matter-resolve'));
    const list = await screen.findByTestId('resolve-ref-ambiguous');
    expect(list).toHaveTextContent('Fits 1');
    expect(list).not.toHaveTextContent('Imports it');
  });

  it('an entry nothing builds on can be settled too', async () => {
    await store('catalog', catalog());
    await profile('Version 1');
    await profile('Version 2');
    openPage(`/ssps/${await sspWith(false)}`);
    await pick('Version 1');
    expect(within(await screen.findByTestId('back-matter-document')).getByRole('link', { name: 'Version 1' })).toBeInTheDocument();
  });

  it('a catalog is read-only: it says that several fit and offers nothing', async () => {
    await profile('Version 1');
    await profile('Version 2');
    await store('catalog', catalog([entry()]));
    openPage(`/catalogs/${CATALOG}`);
    expect(await screen.findByTestId('back-matter-several')).toHaveTextContent('2 documents');
    expect(screen.queryByTestId('back-matter-resolve')).toBeNull();
  });
});
