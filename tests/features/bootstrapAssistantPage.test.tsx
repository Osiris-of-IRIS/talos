/**
 * SSP bootstrap assistant wizard page (ADR-0026): prerequisite gating, catalog + methodology
 * selection, generation, idempotent re-run.
 * Covers TEST-ASST-02, TEST-BOOTSTRAP-02, TEST-BOOTSTRAP-03 (Single System variant), TEST-BOOTSTRAP-09
 * (baseline profile picker and re-run dialog, ADR-0053), TEST-BOOTSTRAP-12 (default information types, ADR-0056).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Profile } from '@/models/profile';
import { BootstrapAssistantPage } from '@/features/bootstrap/BootstrapAssistantPage';
import catalogDoc from '../data/catalog-target-object-categories.json';

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({
    rows: [
      {
        title: 'Anwendungen',
        definition: '',
        typ: 'IT-Systeme',
        category: '',
        synonyms: '',
        parentUuid: undefined,
        uuid: '7e41ecf5-1831-4691-ad0c-4fc7bbc1b871',
      },
    ],
    fromCache: false,
  })),
}));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({
    assets: [],
    assetTypes: [],
    loading: false,
    error: null,
    warnings: [],
  });
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [] });
});

async function seedCatalog() {
  await ArtifactRepository.forType('catalog').create({
    uuid: catalogDoc.catalog.uuid,
    type: 'catalog',
    origin: 'user',
    artifact: catalogDoc.catalog,
  });
}

async function seedAsset() {
  await useAssetsStore
    .getState()
    .importCsvTrio(
      'uuid,title\nclient-pc,Desktop\n',
      'asset-id,name,asset-type,description,security-sensitivity-level,information-types\nC001,Finance Clients,client-pc,,normal,\n',
      'asset_type_uuid,targetobj_class_uuid\nclient-pc,7e41ecf5-1831-4691-ad0c-4fc7bbc1b871\n',
    );
}

const PROFILE_UUID = '9f9f9f9f-0000-4000-8000-000000000001';

async function seedProfile() {
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid: PROFILE_UUID,
    type: 'profile',
    origin: 'user',
    artifact: {
      uuid: PROFILE_UUID,
      metadata: {
        title: 'Baseline Profile',
        version: '1.0.0',
        oscalVersion: '1.2.2',
        lastModified: '2026-07-02T10:00:00Z',
      },
      imports: [{ href: `#${catalogDoc.catalog.uuid}`, includeAll: {} }],
    } as Profile,
  });
}

async function runBsi(user: ReturnType<typeof userEvent.setup>, informationTypes = '') {
  await waitFor(() => expect(screen.getByTestId('bootstrap-methodology-bsi')).toBeInTheDocument());
  await user.click(screen.getByTestId('bootstrap-methodology-bsi'));
  await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), catalogDoc.catalog.uuid);
  await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
  await user.click(screen.getByTestId('bootstrap-next'));
  if (informationTypes) await user.type(screen.getByTestId('bootstrap-default-information-types'), informationTypes);
  await user.click(screen.getByTestId('bootstrap-generate'));
}

describe('BootstrapAssistantPage', () => {
  it('uses the entered default information types for assets without any; the ISMS SSP gets them too (ADR-0056)', async () => {
    await act(async () => {
      await seedAsset(); // C001 lists no information type
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await runBsi(user, 'Bürodokumente, Personaldaten');
    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    const all = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(all).toHaveLength(2);
    for (const ssp of all) {
      expect(ssp.artifact.systemCharacteristics.systemInformation.informationTypes.map((t) => t.title)).toEqual([
        'Bürodokumente',
        'Personaldaten',
      ]);
    }
    expect(screen.queryByTestId('bootstrap-warnings')?.textContent ?? '').not.toContain('information type');
  });

  it('shows a loading indicator instead of a false "no assets" banner while the stores are still loading', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    // Simulate the moment right after mount, before load() resolves: a user with existing
    // assets+catalogs should not see the prerequisite banner flash. Stub `load` to never resolve
    // so the loading state stays deterministic for the test's synchronous assertions below —
    // restored afterward so later tests in this file get the real store behavior back.
    const realAssetsLoad = useAssetsStore.getState().load;
    const realCatalogsLoad = useCatalogsStore.getState().load;
    useAssetsStore.setState({ loading: true, load: () => new Promise(() => {}) });
    useCatalogsStore.setState({ loading: true, load: () => new Promise(() => {}) });

    const { unmount } = render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    try {
      expect(screen.queryByTestId('bootstrap-no-assets')).not.toBeInTheDocument();
      expect(screen.queryByTestId('bootstrap-no-catalogs')).not.toBeInTheDocument();
    } finally {
      // Unmount before restoring the real `load` so the store-state change isn't applied to a
      // still-mounted component outside of React's act() tracking.
      unmount();
      useAssetsStore.setState({ load: realAssetsLoad });
      useCatalogsStore.setState({ load: realCatalogsLoad });
    }
  });

  it('shows the no-assets prerequisite message when the workspace has no assets', async () => {
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('bootstrap-no-assets')).toBeInTheDocument();
    expect(screen.queryByTestId('bootstrap-generate')).not.toBeInTheDocument();
  });

  it('shows the no-catalogs message once assets exist but no catalog is uploaded', async () => {
    await act(async () => {
      await seedAsset();
    });
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('bootstrap-no-catalogs')).toBeInTheDocument();
  });

  it('generates SSPs and reports the created count', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );

    // BSI-style keeps the catalog picker; NIST-style picks a profile (ADR-0053 §2).
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-methodology-bsi')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('bootstrap-methodology-bsi'));
    await user.selectOptions(
      screen.getByTestId('bootstrap-catalog-select'),
      catalogDoc.catalog.uuid,
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    await user.click(screen.getByTestId('bootstrap-next'));
    await user.click(screen.getByTestId('bootstrap-generate'));

    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    // BSI-style: 1 ISMS SSP + 1 per mapped asset (one asset here) = 2 created
    expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('2 SSP(s) created');

    const all = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(all).toHaveLength(2);
    // ADR-0053 §1: one generated profile per category in use + the ISMS profile.
    expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('2 profile(s) created');
    expect(await ArtifactRepository.forType<Profile>('profile').getAll()).toHaveLength(2);
  });

  it('re-running asks first; "update" keeps the SSPs and reports them as updated (ADR-0053 §3)', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await runBsi(user);
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('2 SSP(s) created'),
    );
    expect(screen.queryByTestId('bootstrap-rerun-dialog')).not.toBeInTheDocument(); // nothing existed yet

    await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
    await user.click(screen.getByTestId('bootstrap-generate'));
    await waitFor(() => expect(screen.getByTestId('bootstrap-rerun-dialog')).toBeInTheDocument());
    expect(screen.getByTestId('bootstrap-rerun-dialog')).toHaveTextContent('2');
    await user.click(screen.getByTestId('bootstrap-rerun-update'));
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-result')).toHaveTextContent(
        '0 SSP(s) created, 2 SSP(s) updated',
      ),
    );

    const all = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(all).toHaveLength(2);
    expect(await ArtifactRepository.forType<Profile>('profile').getAll()).toHaveLength(2);
  });

  it('the re-run question names the SSPs whose baseline changes (ADR-0053 §3a)', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await runBsi(user);
    await screen.findByTestId('bootstrap-result');
    await user.click(screen.getByTestId('bootstrap-generate'));
    expect(within(await screen.findByTestId('bootstrap-rerun-dialog')).queryByTestId('bootstrap-rerun-baselines')).toBeNull();
    await user.click(screen.getByTestId('bootstrap-rerun-cancel'));

    // The user points one SSP at another profile.
    const ssps = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const profiles = await ArtifactRepository.forType<Profile>('profile').getAll();
    const isms = (await ssps.getAll()).find((s) => s.artifact.metadata.title === 'ISMS')!;
    const other = (await ssps.getAll()).find((s) => s.uuid !== isms.uuid)!;
    await ssps.update(isms.uuid, { ...isms.artifact, importProfile: other.artifact.importProfile, backMatter: other.artifact.backMatter });
    await user.click(screen.getByTestId('bootstrap-generate'));
    const note = await screen.findByTestId('bootstrap-rerun-baselines');
    expect(note).toHaveTextContent('The baseline of 1 SSPs changes.');
    for (const p of profiles) expect(note).toHaveTextContent(p.artifact.metadata.title);
  });

  it('re-run "recreate" also updates in place; "cancel" writes nothing', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await runBsi(user);
    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    const firstUpdatedAt = (
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()
    )
      .map((r) => r.updatedAt)
      .sort();

    await user.click(screen.getByTestId('bootstrap-generate'));
    await waitFor(() => expect(screen.getByTestId('bootstrap-rerun-dialog')).toBeInTheDocument());
    await user.click(screen.getByTestId('bootstrap-rerun-cancel'));
    await waitFor(() =>
      expect(screen.queryByTestId('bootstrap-rerun-dialog')).not.toBeInTheDocument(),
    );
    const afterCancel = (
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()
    )
      .map((r) => r.updatedAt)
      .sort();
    expect(afterCancel).toEqual(firstUpdatedAt);

    await user.click(screen.getByTestId('bootstrap-generate'));
    await waitFor(() => expect(screen.getByTestId('bootstrap-rerun-dialog')).toBeInTheDocument());
    await user.click(screen.getByTestId('bootstrap-rerun-recreate'));
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-result')).toHaveTextContent(
        '0 SSP(s) created, 2 SSP(s) updated',
      ),
    );
    expect(
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    ).toHaveLength(2);
  });

  it('NIST-style picks a profile (no catalog picker) and the SSP imports it (ADR-0053 §2)', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
      await seedProfile();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-profile-select')).toBeInTheDocument());
    expect(screen.queryByTestId('bootstrap-catalog-select')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-profile-select')).toHaveTextContent('Baseline Profile'),
    );
    await user.selectOptions(screen.getByTestId('bootstrap-profile-select'), PROFILE_UUID);
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    await user.click(screen.getByTestId('bootstrap-next'));
    await user.click(screen.getByTestId('bootstrap-generate'));
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('1 SSP(s) created'),
    );

    const [ssp] =
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(ssp!.artifact.importProfile.href).toMatch(/^#/);
    const resource = ssp!.artifact.backMatter?.resources?.find(
      (r) => `#${r.uuid}` === ssp!.artifact.importProfile.href,
    );
    expect(resource?.documentIds?.[0]?.identifier).toBe(PROFILE_UUID);
  });

  it('NIST-style shows a hint linking to Profiles when the workspace has no profile', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-no-profiles')).toBeInTheDocument());
    expect(screen.getByTestId('bootstrap-next')).toBeDisabled();
  });

  it('Single System variant: generates exactly one SSP for the picked asset + catalog', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-methodology-single-system')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('bootstrap-methodology-single-system'));
    await user.selectOptions(screen.getByTestId('bootstrap-single-asset-select'), 'C001');
    await user.selectOptions(
      screen.getByTestId('bootstrap-single-source-select'),
      catalogDoc.catalog.uuid,
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    await user.click(screen.getByTestId('bootstrap-next'));
    await user.click(screen.getByTestId('bootstrap-generate'));

    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('1 SSP(s) created');

    const all = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(all).toHaveLength(1);
  });

  it('Single System variant: also accepts a workspace profile as the baseline', async () => {
    await act(async () => {
      await seedAsset();
      await seedCatalog();
      await ArtifactRepository.forType<Profile>('profile').create({
        uuid: '9f9f9f9f-0000-4000-8000-000000000001',
        type: 'profile',
        origin: 'user',
        artifact: {
          uuid: '9f9f9f9f-0000-4000-8000-000000000001',
          metadata: {
            title: 'Baseline Profile',
            version: '1.0.0',
            oscalVersion: '1.2.2',
            lastModified: '2026-07-02T10:00:00Z',
          },
          imports: [{ href: `#${catalogDoc.catalog.uuid}`, includeAll: {} }],
        } as Profile,
      });
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BootstrapAssistantPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-methodology-single-system')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('bootstrap-methodology-single-system'));
    await user.selectOptions(screen.getByTestId('bootstrap-single-asset-select'), 'C001');
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-single-source-select')).toHaveTextContent(
        'Baseline Profile',
      ),
    );
    await user.selectOptions(
      screen.getByTestId('bootstrap-single-source-select'),
      '9f9f9f9f-0000-4000-8000-000000000001',
    );
    await waitFor(() => expect(screen.getByTestId('bootstrap-next')).toBeEnabled());
    await user.click(screen.getByTestId('bootstrap-next'));
    await user.click(screen.getByTestId('bootstrap-generate'));

    await waitFor(() => expect(screen.getByTestId('bootstrap-result')).toBeInTheDocument());
    expect(screen.getByTestId('bootstrap-result')).toHaveTextContent('1 SSP(s) created');
  });
});
