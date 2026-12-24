/**
 * Compliance gate (ADR-0040, PO decision backlog #3): only OSCAL-compliant artifacts may be used as
 * input to a later step. At every consumption point a non-compliant candidate is marked in the
 * picker, picking it is refused, and the UI says why and which fields to fix; compliant inputs keep
 * working. Consumption points (ADR-0040 §"Consumption points"):
 *   G1 SSP editor › import-profile            G5 component-definition editor › import-component-definition
 *   G2 SSP editor › component import (+refresh, G2b) G6 component-definition editor › control-implementation source
 *   G3 profile editor › add import             G7 component-definition assistant › source
 *   G4 profile assistant › source              G8 bootstrap assistant › baseline (catalog / profile)
 *   G2c SSP editor › "Apply to…" of a component  G2d SSP editor › suggested description of a by-component
 * Decision IDs: ADR-0001, ADR-0040, ADR-0032, ADR-0036, ADR-0026, ADR-0014, ADR-0023.
 * Covers TEST-SCHEMA-08.
 */
import type React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests, getComplianceStats } from '@/data/complianceCheck';
import { createSspGroup } from '@/data/sspGroupRepository';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import { ToastProvider } from '@/shared/toast';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import { ProfileCreationAssistantPage } from '@/features/profiles/ProfileCreationAssistantPage';
import { ComponentDefinitionEditorPage } from '@/features/componentDefinitions/ComponentDefinitionEditorPage';
import { ComponentDefinitionAssistantPage } from '@/features/componentDefinitions/ComponentDefinitionAssistantPage';
import { BootstrapAssistantPage } from '@/features/bootstrap/BootstrapAssistantPage';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { SystemSecurityPlan } from '@/models/ssp';
import { importComponentFromDefinition } from '@/features/ssps/componentImport';
import { createBlankSsp } from '@/features/ssps/blank';

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({ rows: [], fromCache: false })),
}));

const LM = '2026-11-19T10:00:00Z';
const GOOD_CATALOG = '1a1a1a1a-0000-4000-8000-000000000001';
const BAD_CATALOG = '1a1a1a1a-0000-4000-8000-000000000002';
const GOOD_PROFILE = '2b2b2b2b-0000-4000-8000-000000000001';
const BAD_PROFILE = '2b2b2b2b-0000-4000-8000-000000000002';
const GOOD_CDEF = '3c3c3c3c-0000-4000-8000-000000000001';
const BAD_CDEF = '3c3c3c3c-0000-4000-8000-000000000002';

function catalog(uuid: string, title: string, lastModified?: string): Catalog {
  return {
    uuid,
    metadata: {
      title,
      version: '1.0.0',
      oscalVersion: '1.2.3',
      ...(lastModified ? { lastModified } : {}),
    },
    controls: [{ id: 'CTRL-1', title: 'Control One' }],
  };
}

function profile(uuid: string, title: string, lastModified?: string): Profile {
  return {
    uuid,
    metadata: {
      title,
      version: '1.0.0',
      oscalVersion: '1.2.3',
      ...(lastModified ? { lastModified } : {}),
    },
    imports: [{ href: `#${GOOD_CATALOG}`, includeAll: {} }],
    merge: { asIs: true },
  };
}

function cdef(uuid: string, title: string, lastModified?: string): ComponentDefinition {
  return {
    uuid,
    metadata: {
      title,
      version: '1.0.0',
      oscalVersion: '1.2.3',
      ...(lastModified ? { lastModified } : {}),
    },
    components: [
      {
        uuid: uuid.replace(/1$|2$/, '9'),
        type: 'software',
        title: `${title} component`,
        description: 'A component.',
      },
    ],
  };
}

async function seedAll() {
  const c = ArtifactRepository.forType<Catalog>('catalog');
  await c.create({
    uuid: GOOD_CATALOG,
    type: 'catalog',
    origin: 'user',
    artifact: catalog(GOOD_CATALOG, 'Good Catalog', LM),
  });
  // Missing metadata.last-modified → not OSCAL compliant (e.g. a hand-made or third-party file).
  await c.create({
    uuid: BAD_CATALOG,
    type: 'catalog',
    origin: 'imported',
    artifact: catalog(BAD_CATALOG, 'Broken Catalog'),
  });
  const p = ArtifactRepository.forType<Profile>('profile');
  await p.create({
    uuid: GOOD_PROFILE,
    type: 'profile',
    origin: 'user',
    artifact: profile(GOOD_PROFILE, 'Good Profile', LM),
  });
  await p.create({
    uuid: BAD_PROFILE,
    type: 'profile',
    origin: 'imported',
    artifact: profile(BAD_PROFILE, 'Broken Profile'),
  });
  const d = ArtifactRepository.forType<ComponentDefinition>('componentDefinition');
  await d.create({
    uuid: GOOD_CDEF,
    type: 'componentDefinition',
    origin: 'user',
    artifact: cdef(GOOD_CDEF, 'Good CD', LM),
  });
  await d.create({
    uuid: BAD_CDEF,
    type: 'componentDefinition',
    origin: 'imported',
    artifact: cdef(BAD_CDEF, 'Broken CD'),
  });
}

function renderAt(path: string, routePath: string, element: React.JSX.Element) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="*" element={<div data-testid="landed" />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

/** The blocked-input notice names the artifact and the field to fix (metadata › last modified). */
async function expectBlocked(title: string) {
  const notice = await screen.findByTestId('input-blocked-notice');
  expect(notice).toHaveTextContent(title);
  expect(notice).toHaveTextContent('Metadata › Last modified: Required field is missing.');
  return notice;
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  useAssetsStore.setState({
    assets: [],
    assetTypes: [],
    loading: false,
    error: null,
    warnings: [],
  });
  useCatalogsStore.setState({ items: [], loading: false, error: null, warnings: [] });
  await seedAll();
});

afterEach(() => {
  // @ts-expect-error test-only cleanup of the global override
  delete globalThis.confirm;
});

describe('G1 SSP editor › import-profile', () => {
  it('marks the non-compliant profile in the picker and refuses it with an explanation', async () => {
    const confirm = vi.fn(() => true);
    globalThis.confirm = confirm;
    const user = userEvent.setup();
    renderAt('/ssps/new', '/ssps/new', <SspEditorPage />);
    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Profile');
    const bad = await screen.findByText('Broken Profile');
    await waitFor(() => expect(bad.closest('li')).toHaveTextContent('not OSCAL-compliant'));
    await user.click(bad);
    await expectBlocked('Broken Profile');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ssp-import-profile-resolved')).not.toBeInTheDocument();
    expect(getComplianceStats().gateBlocked).toBeGreaterThan(0);
  });

  it('a compliant profile is accepted (and clears an earlier notice)', async () => {
    globalThis.confirm = () => true;
    const user = userEvent.setup();
    renderAt('/ssps/new', '/ssps/new', <SspEditorPage />);
    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Profile');
    await user.click(await screen.findByText('Broken Profile'));
    await expectBlocked('Broken Profile');
    // Leave the field and come back, so re-focusing the picker reopens it.
    await user.click(screen.getByTestId('tab-metadata'));
    await user.click(screen.getByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Good');
    await user.click(await screen.findByText('Good Profile'));
    await waitFor(() =>
      expect(screen.getByTestId('ssp-import-profile-resolved')).toHaveTextContent('Good Profile'),
    );
    expect(screen.queryByTestId('input-blocked-notice')).not.toBeInTheDocument();
  });
});

describe('G2 SSP editor › component import from a component-definition', () => {
  it('refuses a non-compliant component-definition; a compliant one imports', async () => {
    const user = userEvent.setup();
    renderAt('/ssps/new', '/ssps/new', <SspEditorPage />);
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), BAD_CDEF);
    await expectBlocked('Broken CD');
    expect(screen.getByTestId('si-import')).toBeDisabled();

    await user.selectOptions(screen.getByTestId('si-cd-select'), GOOD_CDEF);
    await user.selectOptions(screen.getByTestId('si-component-select'), 'Good CD component');
    await waitFor(() => expect(screen.getByTestId('si-import')).toBeEnabled());
    await user.click(screen.getByTestId('si-import'));
    // + the seeded this-system component (ADR-0041 setting, default on)
    expect(screen.getAllByTestId('si-component')).toHaveLength(2);
  });
});

describe('G2b SSP editor › refresh a stale imported component', () => {
  it('refuses to refresh from a source component-definition that has become non-compliant', async () => {
    const d = ArtifactRepository.forType<ComponentDefinition>('componentDefinition');
    const source = cdef(GOOD_CDEF, 'Good CD', LM);
    const sc = importComponentFromDefinition(GOOD_CDEF, source.components![0]!);
    const ssp = createBlankSsp();
    ssp.metadata.title = 'Stale SSP';
    ssp.systemImplementation.components.push(sc);
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
      uuid: ssp.uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: ssp,
    });
    // The source changes (→ stale) and loses its last-modified (→ not compliant).
    const changed = cdef(GOOD_CDEF, 'Good CD');
    changed.components![0]!.description = 'A changed component.';
    // As an import: a save in TALOS would set last-modified (ADR-0072).
    await d.replaceContent(GOOD_CDEF, changed, {}, crypto.randomUUID());

    const user = userEvent.setup();
    renderAt(`/ssps/${ssp.uuid}/edit`, '/ssps/:uuid/edit', <SspEditorPage />);
    await user.click(await screen.findByTestId('tab-implementation'));
    await user.click(await screen.findByTestId('si-component-summary'));
    await user.click(await screen.findByTestId('si-refresh-component'));
    await expectBlocked('Good CD');
    expect(screen.getByTestId('si-component-description-textarea')).toHaveValue('A component.');
  });
});

/** An SSP with a component of the good and one of the broken component-definition, and what their sources say about CTRL-1. */
describe('an SSP with imported components', () => {
  const GROUP = '4d4d4d4d-0000-4000-8000-000000000001';
  const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const describing = (uuid: string, title: string, lastModified?: string) => {
    const cd = cdef(uuid, title, lastModified);
    cd.components![0]!.controlImplementations = [
      {
        uuid: uuid.replace(/1$|2$/, '7'),
        source: `#${GOOD_CATALOG}`,
        description: '',
        implementedRequirements: [{ uuid: uuid.replace(/1$|2$/, '8'), controlId: 'CTRL-1', description: `As ${title} says.` }],
      },
    ];
    return cd;
  };
  const seedSsp = async (title: string, components: SystemSecurityPlan['systemImplementation']['components'] = []) => {
    const ssp = createBlankSsp();
    ssp.metadata.title = title;
    ssp.systemImplementation.components.push(...components);
    ssp.controlImplementation.implementedRequirements = [{ uuid: crypto.randomUUID(), controlId: 'CTRL-1', byComponents: [] }];
    setSspGroupIds(ssp, [GROUP]);
    await ssps().create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
    return ssp.uuid;
  };

  let source: string;
  let target: string;
  beforeEach(async () => {
    const definitions = ArtifactRepository.forType<ComponentDefinition>('componentDefinition');
    const good = describing(GOOD_CDEF, 'Good CD', LM);
    const bad = describing(BAD_CDEF, 'Broken CD');
    // As imports: a save in TALOS would set last-modified (ADR-0072).
    await definitions.replaceContent(GOOD_CDEF, good, {}, crypto.randomUUID());
    await definitions.replaceContent(BAD_CDEF, bad, {}, crypto.randomUUID());
    await createSspGroup({ uuid: GROUP, title: 'Servers' });
    source = await seedSsp('Source SSP', [importComponentFromDefinition(GOOD_CDEF, good.components![0]!), importComponentFromDefinition(BAD_CDEF, bad.components![0]!)]);
    target = await seedSsp('Target SSP');
  });

  async function openEditor() {
    const user = userEvent.setup();
    renderAt(`/ssps/${source}/edit`, '/ssps/:uuid/edit', <SspEditorPage />);
    await user.click(await screen.findByTestId('tab-implementation'));
    // Both checks are done: what is missing from here on is refused, not just late.
    await waitFor(() => expect(within(screen.getByTestId('si-cd-select')).getByRole('option', { name: /Broken CD/ })).toHaveTextContent('not OSCAL-compliant'));
    return user;
  }
  const openComponent = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
    await user.click(screen.getAllByTestId('si-component-summary').find((s) => s.textContent!.includes(title))!);
    return within(screen.getByTestId('si-component-body'));
  };

  it('G2c "Apply to…": offered for a component of a compliant source, which other SSPs then get', async () => {
    const user = await openEditor();
    const body = await openComponent(user, 'Good CD component');
    await user.click(await body.findByTestId('apply-to-scope-button'));
    await waitFor(async () => expect((await ssps().get(target))!.artifact.systemImplementation.components.map((c) => c.title)).toContain('Good CD component'));
  });

  it('G2c: not offered for a component whose source is not compliant', async () => {
    const user = await openEditor();
    const body = await openComponent(user, 'Broken CD component');
    expect(body.getByTestId('si-remove-component')).toBeInTheDocument();
    expect(body.queryByTestId('apply-to-control')).not.toBeInTheDocument();
  });

  it('G2c: not offered any more once the source has become non-compliant', async () => {
    await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').replaceContent(GOOD_CDEF, describing(GOOD_CDEF, 'Good CD'), {}, crypto.randomUUID());
    const user = await openEditor();
    await waitFor(() => expect(within(screen.getByTestId('si-cd-select')).getByRole('option', { name: /Good CD/ })).toHaveTextContent('not OSCAL-compliant'));
    const body = await openComponent(user, 'Good CD component');
    expect(body.queryByTestId('apply-to-control')).not.toBeInTheDocument();
  });

  describe('G2d the description of a component for a control', () => {
    async function addByComponent() {
      const user = await openEditor();
      await user.click(screen.getByTestId('tab-control-implementation'));
      await user.click(await screen.findByTestId('ir-summary'));
      await user.click(screen.getByTestId('ci-add-by-component'));
      return user;
    }
    const description = () => screen.getByTestId('bc-description-textarea');

    it('is suggested from a compliant source', async () => {
      const user = await addByComponent();
      await user.selectOptions(screen.getByTestId('bc-component-select'), 'Good CD component');
      expect(description()).toHaveValue('As Good CD says.');
    });

    it('is not suggested from a source that is not compliant; the component can still be chosen', async () => {
      const user = await addByComponent();
      await user.selectOptions(screen.getByTestId('bc-component-select'), 'Broken CD component');
      expect(screen.getByTestId('bc-component-select')).toHaveDisplayValue('Broken CD component');
      expect(description()).toHaveValue('');
    });

    it('never replaces what was typed', async () => {
      const user = await addByComponent();
      await user.type(description(), 'Mine');
      await user.selectOptions(screen.getByTestId('bc-component-select'), 'Good CD component');
      expect(description()).toHaveValue('Mine');
    });
  });
});

describe('G3 profile editor › add import', () => {
  it('refuses to import a non-compliant catalog', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/new', '/profiles/new', <ProfileEditorPage />);
    await user.click(await screen.findByTestId('tab-imports'));
    await user.type(screen.getByTestId('profile-import-picker-input'), 'Catalog');
    await user.click(await screen.findByText('Broken Catalog'));
    await user.click(screen.getByTestId('profile-import-add'));
    await expectBlocked('Broken Catalog');
    expect(screen.queryAllByTestId('profile-import-item')).toHaveLength(0);
  });

  it('accepts a schema-valid catalog without a creator — a warning, never a gate block (PO 2026-12-06)', async () => {
    const uuid = '1a1a1a1a-0000-4000-8000-000000000003';
    const noCreator = catalog(uuid, 'Creatorless Catalog', LM);
    noCreator.metadata = { ...noCreator.metadata, roles: [], parties: [], responsibleParties: [] };
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid, type: 'catalog', origin: 'imported', artifact: noCreator });
    const user = userEvent.setup();
    renderAt('/profiles/new', '/profiles/new', <ProfileEditorPage />);
    await user.click(await screen.findByTestId('tab-imports'));
    await user.type(screen.getByTestId('profile-import-picker-input'), 'Creatorless');
    const option = await screen.findByText('Creatorless Catalog');
    expect(option.closest('[data-testid="es-result"]')).not.toHaveTextContent('not OSCAL-compliant');
    await user.click(option);
    await user.click(screen.getByTestId('profile-import-add'));
    await waitFor(() => expect(screen.getAllByTestId('profile-import-item')).toHaveLength(1));
    expect(screen.queryByTestId('input-blocked-notice')).not.toBeInTheDocument();
  });
});

describe('G4 profile assistant › source', () => {
  it('blocks a non-compliant source catalog and disables Create', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/assistant', '/profiles/assistant', <ProfileCreationAssistantPage />);
    await user.type(screen.getByTestId('md-title'), 'P');
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Catalog');
    await user.click(await screen.findByText('Broken Catalog'));
    await expectBlocked('Broken Catalog');
    expect(screen.getByTestId('profile-assistant-create')).toBeDisabled();
  });
});

describe('G5 component-definition editor › import-component-definition', () => {
  it('refuses a non-compliant component-definition import', async () => {
    const user = userEvent.setup();
    renderAt(
      '/component-definitions/new',
      '/component-definitions/new',
      <ComponentDefinitionEditorPage />,
    );
    await user.click(await screen.findByTestId('tab-imports'));
    await user.type(screen.getByTestId('cdef-import-picker-input'), 'CD');
    await user.click(await screen.findByText('Broken CD'));
    await user.click(screen.getByTestId('cdef-import-add'));
    await expectBlocked('Broken CD');
    expect(screen.queryAllByTestId('cdef-import-item')).toHaveLength(0);
  });
});

describe('G6 component-definition editor › control-implementation source', () => {
  it('refuses a non-compliant catalog as source', async () => {
    const user = userEvent.setup();
    renderAt(
      '/component-definitions/new',
      '/component-definitions/new',
      <ComponentDefinitionEditorPage />,
    );
    await user.click(await screen.findByTestId('tab-components'));
    await user.click(screen.getByTestId('add-component'));
    await user.click(screen.getByTestId('add-control-implementation'));
    await user.type(screen.getByTestId('ci-source-input'), 'Catalog');
    await user.click(await screen.findByText('Broken Catalog'));
    await expectBlocked('Broken Catalog');
    expect(screen.queryByTestId('ci-source-resolved')).not.toBeInTheDocument();
  });
});

describe('G7 component-definition assistant › source', () => {
  it('blocks a non-compliant source: no requirement rows, Create disabled', async () => {
    const user = userEvent.setup();
    renderAt(
      '/component-definitions/assistant',
      '/component-definitions/assistant',
      <ComponentDefinitionAssistantPage />,
    );
    await user.type(screen.getByTestId('cdefa-component-title'), 'X');
    await user.type(screen.getByTestId('cdefa-source-picker-input'), 'Catalog');
    await user.click(await screen.findByText('Broken Catalog'));
    await expectBlocked('Broken Catalog');
    expect(screen.queryAllByTestId('cdefa-requirement-row')).toHaveLength(0);
    expect(screen.getByTestId('cdefa-create')).toBeDisabled();
  });
});

describe('G8 bootstrap assistant › baseline', () => {
  async function seedAsset() {
    await useAssetsStore
      .getState()
      .importCsvTrio(
        'uuid,title\nserver,Server\n',
        'asset-id,name,asset-type,description,security-sensitivity-level,information-types\nS001,Web,server,,normal,\n',
        'asset_type_uuid,targetobj_class_uuid\nserver,7e41ecf5-1831-4691-ad0c-4fc7bbc1b871\n',
      );
  }

  it('BSI-style: a non-compliant catalog baseline is blocked, Generate disabled', async () => {
    await act(async () => {
      await seedAsset();
    });
    const user = userEvent.setup();
    renderAt('/bootstrap', '/bootstrap', <BootstrapAssistantPage />);
    // BSI-style picks a catalog; NIST-style picks a profile (ADR-0053 §2, next test).
    await waitFor(() => expect(screen.getByTestId('bootstrap-methodology-bsi')).toBeInTheDocument());
    await user.click(screen.getByTestId('bootstrap-methodology-bsi'));
    await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), BAD_CATALOG);
    await expectBlocked('Broken Catalog');
    expect(screen.getByTestId('bootstrap-generate')).toBeDisabled();
    await user.selectOptions(screen.getByTestId('bootstrap-catalog-select'), GOOD_CATALOG);
    await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
  });

  it('NIST-style: a non-compliant profile baseline is blocked, Generate disabled (ADR-0053 §2)', async () => {
    await act(async () => {
      await seedAsset();
    });
    const user = userEvent.setup();
    renderAt('/bootstrap', '/bootstrap', <BootstrapAssistantPage />);
    await waitFor(() => expect(screen.getByTestId('bootstrap-profile-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('bootstrap-profile-select'), BAD_PROFILE);
    await expectBlocked('Broken Profile');
    expect(screen.getByTestId('bootstrap-generate')).toBeDisabled();
    await user.selectOptions(screen.getByTestId('bootstrap-profile-select'), GOOD_PROFILE);
    await waitFor(() => expect(screen.getByTestId('bootstrap-generate')).toBeEnabled());
  });

  it('single-system: a non-compliant profile baseline is blocked; nothing is generated', async () => {
    await act(async () => {
      await seedAsset();
    });
    const user = userEvent.setup();
    renderAt('/bootstrap', '/bootstrap', <BootstrapAssistantPage />);
    await waitFor(() =>
      expect(screen.getByTestId('bootstrap-methodology-single-system')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('bootstrap-methodology-single-system'));
    await user.selectOptions(screen.getByTestId('bootstrap-single-asset-select'), 'S001');
    await user.selectOptions(screen.getByTestId('bootstrap-single-source-select'), BAD_PROFILE);
    await expectBlocked('Broken Profile');
    expect(screen.getByTestId('bootstrap-generate')).toBeDisabled();
    expect(
      await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    ).toHaveLength(0);
  });
});
