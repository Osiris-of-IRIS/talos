/**
 * SSP editor: create/edit, system-characteristics, system-implementation (component import +
 * staleness + refresh), control-implementation (requirements + by-components + status),
 * import-profile picker + apply-time "add all controls" offer (ADR-0032 §7), and
 * default-collapsed sections/rows. Decision IDs: ADR-0001, ADR-0003, ADR-0017, ADR-0023, ADR-0032.
 * Covers TEST-SSP-03.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TALOS_NS } from '@/models/talosProps';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { updateUserSettings } from '@/data/userSettingsStore';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { parseOscalUpload } from '@/data/fileIo';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import catalogJson from '../data/catalog-minimal.json';
import { createSspGroup } from '@/data/sspGroupRepository';
import { ToastProvider } from '@/shared/toast';
import { importComponentFromDefinition } from '@/features/ssps/componentImport';

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const cdRepo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');
const catalogRepo = () => ArtifactRepository.forType<Catalog>('catalog');
const profileRepo = () => ArtifactRepository.forType<Profile>('profile');

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ssps/new" element={<SspEditorPage />} />
        <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        <Route path="/ssps/:uuid" element={<div data-testid="detail-landed" />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function seedComponentDefinition() {
  const cdUuid = '77777777-7777-4777-8777-777777777777';
  await cdRepo().create({
    uuid: cdUuid,
    type: 'componentDefinition',
    origin: 'user',
    artifact: {
      uuid: cdUuid,
      metadata: { title: 'nginx CD', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
      components: [
        {
          uuid: 'c0c0c0c0-0000-4000-8000-00000000c0c0',
          type: 'software',
          title: 'nginx',
          description: 'Reverse proxy and web server.',
        },
      ],
    },
  });
  return cdUuid;
}

async function seedComponentDefinitionWithRequirement() {
  const cdUuid = '88888888-8888-4888-8888-888888888888';
  await cdRepo().create({
    uuid: cdUuid,
    type: 'componentDefinition',
    origin: 'user',
    artifact: {
      uuid: cdUuid,
      metadata: { title: 'nginx CD', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
      components: [
        {
          uuid: 'c0c0c0c0-0000-4000-8000-00000000c0c0',
          type: 'software',
          title: 'nginx',
          description: 'Reverse proxy and web server.',
          controlImplementations: [
            {
              uuid: 'c1c1c1c1-0000-4000-8000-00000000c1c1',
              source: 'https://example.org/catalog.json',
              description: 'impl',
              implementedRequirements: [
                { uuid: 'c2c2c2c2-0000-4000-8000-00000000c2c2', controlId: 'IA-5', description: 'nginx enforces password policy for admin access.' },
              ],
            },
          ],
        },
      ],
    },
  });
  return cdUuid;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('create', () => {
  it('creates a blank SSP from metadata; a new SSP opens on the Metadata tab (ADR-0047 replaces the auto-expanded sections)', async () => {
    const user = userEvent.setup();
    renderAt('/ssps/new');

    expect(screen.getByTestId('ssp-editor')).toBeInTheDocument();
    expect(screen.getByTestId('tab-metadata')).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByTestId('tab-characteristics'));
    expect(screen.getByTestId('ssp-section-characteristics')).toBeVisible();
    await user.click(screen.getByTestId('tab-metadata'));

    await user.type(screen.getByTestId('md-title'), 'My SSP');
    await user.click(screen.getByTestId('save-ssp'));

    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());
    const all = await sspRepo().getAll();
    expect(all).toHaveLength(1);
    expect(all[0]!.artifact.metadata.title).toBe('My SSP');
    expect(all[0]!.origin).toBe('user');
  });

  it('does not save without a title', async () => {
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-no-component-defs-hint')).toBeInTheDocument());
    await user.click(screen.getByTestId('save-ssp'));
    expect(await sspRepo().count()).toBe(0);
  });

  it('seeds the default creator from global settings when configured (ADR-0033)', async () => {
    await updateUserSettings({ creator: { name: 'Jane Doe', email: 'jane@example.com', uuid: '' } });
    renderAt('/ssps/new');
    await waitFor(() => expect(screen.getByTestId('md-creator-status')).toHaveTextContent('✓'));
    expect(screen.getByTestId('md-party')).toHaveTextContent('Jane Doe');
  });
});

describe('system characteristics', () => {
  it('edits system name, description, status, and authorization boundary', async () => {
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'Chars SSP');
    await user.click(await screen.findByTestId('tab-characteristics'));
    await user.type(screen.getByTestId('sc-system-name'), 'Web Cluster');
    await user.type(screen.getByTestId('sc-description-textarea'), 'Public web hosting.');
    await user.clear(screen.getByTestId('sc-status'));
    await user.type(screen.getByTestId('sc-status'), 'operational');
    await user.type(screen.getByTestId('sc-authorization-boundary-textarea'), 'The cluster and its LB.');

    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const ssp = (await sspRepo().getAll())[0]!.artifact;
    expect(ssp.systemCharacteristics.systemName).toBe('Web Cluster');
    expect(ssp.systemCharacteristics.description).toBe('Public web hosting.');
    expect(ssp.systemCharacteristics.status.state).toBe('operational');
    expect(ssp.systemCharacteristics.authorizationBoundary.description).toBe('The cluster and its LB.');
  });
});

describe('system implementation — import components from component-definitions', () => {
  it('imports a component-definition component into system-implementation.components', async () => {
    await seedComponentDefinition();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'Import SSP');

    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await waitFor(() => expect(within(screen.getByTestId('si-component-select')).getByText('nginx')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    // [0] is the seeded this-system component (user setting, default on — ADR-0041).
    const summaries = screen.getAllByTestId('si-component-summary');
    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toHaveTextContent('This System');
    expect(summaries[1]).toHaveClass('collapsible-toggle'); // UI feedback items 1+4
    expect(summaries[1]).toHaveTextContent('nginx');
    expect(summaries[1]).toHaveTextContent('software');

    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());
    const ssp = (await sspRepo().getAll())[0]!.artifact;
    expect(ssp.systemImplementation.components.map((c) => c.type)).toEqual(['this-system', 'software']);
    expect(ssp.systemImplementation.components[1]!.title).toBe('nginx');
    expect(ssp.systemImplementation.components[1]!.props?.some((p) => p.name === 'source-component-uuid')).toBe(true);
  });

  it('shows no staleness badge immediately after import (source unchanged)', async () => {
    await seedComponentDefinition();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    expect(screen.queryByTestId('si-component-stale-badge')).not.toBeInTheDocument();
  });
});

describe('control implementation — requirements, by-components, status', () => {
  it('adds a requirement with a by-component referencing an imported system component', async () => {
    await seedComponentDefinition();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'CI SSP');

    // import a component first so it's available to the by-components picker
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.type(screen.getByTestId('ir-control-id-input'), 'IA-5');

    await user.click(screen.getByTestId('ci-add-by-component'));
    await waitFor(() => expect(within(screen.getByTestId('bc-component-select')).getByText('nginx')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('bc-component-select'), 'nginx');
    await user.type(screen.getByTestId('bc-description-textarea'), 'nginx enforces password policy.');
    expect(screen.getByTestId('bc-status-remarks-textarea')).toBeDisabled();
    await user.selectOptions(screen.getByTestId('bc-status'), 'implemented');
    await user.type(screen.getByTestId('bc-status-remarks-textarea'), 'Verified in the last audit.');

    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const ssp = (await sspRepo().getAll())[0]!.artifact;
    const ir = ssp.controlImplementation.implementedRequirements[0]!;
    expect(ir.controlId).toBe('IA-5');
    const bc = ir.byComponents![0]!;
    expect(bc.description).toBe('nginx enforces password policy.');
    expect(bc.componentUuid).toBe(ssp.systemImplementation.components.find((c) => c.title === 'nginx')!.uuid);
    // native OSCAL field with remarks (ADR-0044, PO Q2 2026-12-07); no old-form prop
    expect(bc.implementationStatus).toEqual({ state: 'implemented', remarks: 'Verified in the last audit.' });
    expect(bc.props ?? []).toEqual([]);
  });

  it('prefills a new by-component\'s description from the source component\'s matching requirement (item 3, ADR-0028)', async () => {
    await seedComponentDefinitionWithRequirement();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'Prefill SSP');

    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.type(screen.getByTestId('ir-control-id-input'), 'IA-5');
    await user.click(screen.getByTestId('ci-add-by-component'));
    await waitFor(() => expect(within(screen.getByTestId('bc-component-select')).getByText('nginx')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('bc-component-select'), 'nginx');

    await waitFor(() =>
      expect(screen.getByTestId('bc-description-textarea')).toHaveValue(
        'nginx enforces password policy for admin access.',
      ),
    );
  });

  it('does not overwrite a description the user already typed when picking/changing the component', async () => {
    await seedComponentDefinitionWithRequirement();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.type(screen.getByTestId('ir-control-id-input'), 'IA-5');
    await user.click(screen.getByTestId('ci-add-by-component'));
    await user.type(screen.getByTestId('bc-description-textarea'), 'My own custom description.');
    await user.selectOptions(screen.getByTestId('bc-component-select'), 'nginx');

    expect(screen.getByTestId('bc-description-textarea')).toHaveValue('My own custom description.');
  });

  it('control-id search shows "{label|id} {title}" display text, unscoped across all workspace catalogs (item 7)', async () => {
    const { record } = parseOscalUpload<Catalog>(JSON.stringify(catalogJson));
    await catalogRepo().create({ uuid: record.uuid, type: 'catalog', origin: 'imported', artifact: record.artifact });

    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.type(screen.getByTestId('ir-control-id-input'), 'ASST.1.1.2');
    // the control also carries an alt-identifier (ADR-0021), so it's offered twice (once per
    // id form) — both showing the same "{id} {title}" headline text.
    expect((await screen.findAllByText('ASST.1.1.2 Zuweisung')).length).toBeGreaterThan(0);
  });

  it('removing a system-implementation component cascades to remove its by-components entries', async () => {
    await seedComponentDefinition();
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'Cascade SSP');
    await user.click(await screen.findByTestId('tab-implementation'));
    await waitFor(() => expect(screen.getByTestId('si-cd-select')).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('si-cd-select'), 'nginx CD');
    await user.selectOptions(screen.getByTestId('si-component-select'), 'c0c0c0c0-0000-4000-8000-00000000c0c0');
    await user.click(screen.getByTestId('si-import'));

    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.click(screen.getByTestId('ci-add-by-component'));
    await user.selectOptions(screen.getByTestId('bc-component-select'), 'nginx');
    expect(screen.getAllByTestId('bc-row')).toHaveLength(1);

    await user.click(screen.getByTestId('si-remove-component'));
    expect(screen.queryAllByTestId('bc-row')).toHaveLength(0);
  });
});

describe('import-profile picker — resolution + apply-time "add all controls" offer (ADR-0032 §7)', () => {
  const catalogUuid = 'cccccccc-1111-4000-8000-000000000001';

  async function seedCatalog() {
    await catalogRepo().create({
      uuid: catalogUuid,
      type: 'catalog',
      origin: 'user',
      artifact: {
        uuid: catalogUuid,
        metadata: { title: 'Source Catalog', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        controls: [
          { id: 'CTRL-1', title: 'Control One' },
          { id: 'CTRL-2', title: 'Control Two' },
        ],
      },
    });
  }

  async function seedProfile(title: string, imports: Profile['imports']) {
    const profileUuid = globalThis.crypto.randomUUID();
    await profileRepo().create({
      uuid: profileUuid,
      type: 'profile',
      origin: 'user',
      artifact: {
        uuid: profileUuid,
        metadata: { title, version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        imports,
      },
    });
    return profileUuid;
  }

  afterEach(() => {
    // @ts-expect-error test-only cleanup of the global override
    delete globalThis.confirm;
  });

  it('resolves a picked profile via a back-matter reference and offers to add all its controls', async () => {
    await seedCatalog();
    await seedProfile('Baseline Profile', [{ href: `#${catalogUuid}`, includeAll: {} }]);
    globalThis.confirm = () => true;
    const user = userEvent.setup();
    renderAt('/ssps/new');
    await user.type(screen.getByTestId('md-title'), 'Profile-Linked SSP');

    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Baseline');
    await user.click(await screen.findByText('Baseline Profile'));

    await waitFor(() => expect(screen.getByTestId('ssp-import-profile-resolved')).toHaveTextContent('Baseline Profile'));
    await user.click(screen.getByTestId('tab-control-implementation'));
    expect(screen.getAllByTestId('ir-row')).toHaveLength(2);

    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());
    const ssp = (await sspRepo().getAll())[0]!.artifact;
    expect(ssp.importProfile.href.startsWith('#')).toBe(true);
    expect(ssp.controlImplementation.implementedRequirements.map((ir) => ir.controlId).sort()).toEqual([
      'CTRL-1',
      'CTRL-2',
    ]);
  });

  it('adds no requirements when the offer is declined', async () => {
    await seedCatalog();
    await seedProfile('Baseline Profile', [{ href: `#${catalogUuid}`, includeAll: {} }]);
    globalThis.confirm = () => false;
    const user = userEvent.setup();
    renderAt('/ssps/new');

    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Baseline');
    await user.click(await screen.findByText('Baseline Profile'));

    await waitFor(() => expect(screen.getByTestId('ssp-import-profile-resolved')).toBeInTheDocument());
    await user.click(screen.getByTestId('tab-control-implementation'));
    expect(screen.queryAllByTestId('ir-row')).toHaveLength(0);
  });

  it('does not prompt when the picked profile has no resolvable controls', async () => {
    // An empty `imports` would be non-compliant (ADR-0040 gate); an external import is compliant
    // but resolves to no controls.
    await seedProfile('Empty Profile', [{ href: 'https://example.org/catalog.json', includeAll: {} }]);
    let confirmCalls = 0;
    globalThis.confirm = () => {
      confirmCalls += 1;
      return true;
    };
    const user = userEvent.setup();
    renderAt('/ssps/new');

    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Empty');
    await user.click(await screen.findByText('Empty Profile'));

    await waitFor(() => expect(screen.getByTestId('ssp-import-profile-resolved')).toBeInTheDocument());
    expect(confirmCalls).toBe(0);
    expect(screen.queryAllByTestId('ir-row')).toHaveLength(0);
  });

  it('only offers to add controls not already present as implemented requirements', async () => {
    await seedCatalog();
    await seedProfile('Baseline Profile', [{ href: `#${catalogUuid}`, includeAll: {} }]);
    globalThis.confirm = () => true;
    const user = userEvent.setup();
    renderAt('/ssps/new');

    await user.click(await screen.findByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    await user.type(screen.getByTestId('ir-control-id-input'), 'CTRL-1');

    await user.click(await screen.findByTestId('tab-import-profile'));
    await user.type(screen.getByTestId('ssp-import-profile-input'), 'Baseline');
    await user.click(await screen.findByText('Baseline Profile'));

    await waitFor(() => expect(screen.getByTestId('ssp-import-profile-resolved')).toBeInTheDocument());
    // pre-existing CTRL-1 requirement stays put; only the missing CTRL-2 is appended
    expect(screen.getAllByTestId('ir-row')).toHaveLength(2);
  });
});

describe('loaded (existing) SSP — sections and rows collapsed by default', () => {
  const uuid = '99999999-1111-4999-8999-999999999999';

  it('collapses all sections and rows on load, and reflects staleness for a changed source component', async () => {
    const cdUuid = await seedComponentDefinition();
    const compUuid = 'c0c0c0c0-0000-4000-8000-00000000c0c0';
    const scUuid = 'sc-imported-1';
    await sspRepo().create({
      uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: {
        uuid,
        metadata: { title: 'Loaded SSP', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        importProfile: { href: '' },
        systemCharacteristics: {
          systemIds: [],
          systemName: 'Existing System',
          description: 'x',
          systemInformation: { informationTypes: [] },
          status: { state: 'operational' },
          authorizationBoundary: { description: 'x' },
        },
        systemImplementation: {
          users: [],
          components: [
            {
              uuid: scUuid,
              type: 'software',
              title: 'nginx',
              description: 'Reverse proxy and web server.',
              status: { state: 'operational' },
              props: [
                { name: 'source-component-definition-uuid', value: cdUuid, ns: TALOS_NS },
                { name: 'source-component-uuid', value: compUuid, ns: TALOS_NS },
                { name: 'source-snapshot', value: 'deadbeef', ns: TALOS_NS }, // deliberately stale vs. live source
              ],
            },
          ],
        },
        controlImplementation: {
          description: 'x',
          implementedRequirements: [{ uuid: 'ir-1', controlId: 'IA-5', byComponents: [] }],
        },
      },
    });

    renderAt(`/ssps/${uuid}/edit`);
    await waitFor(() => expect(screen.getByTestId('md-title')).toHaveValue('Loaded SSP'));

    expect(screen.queryByTestId('ssp-section-characteristics')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ssp-section-implementation')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ssp-section-control-impl')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByTestId('tab-implementation'));
    expect(screen.queryByTestId('si-component-body')).not.toBeInTheDocument();
    expect(screen.getByTestId('si-component-stale-badge')).toBeInTheDocument();

    // per-item collapse also applies to requirements within Control Implementation
    await user.click(screen.getByTestId('tab-control-implementation'));
    expect(screen.getByTestId('ir-summary')).toHaveTextContent('IA-5');
    expect(screen.getByTestId('ir-row')).toHaveClass('collapsible-section'); // UI feedback items 1+4
    expect(screen.queryByTestId('ir-control-id-input')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('ir-summary'));
    expect(screen.getByTestId('ir-control-id-input')).toHaveValue('IA-5');
  });
});

describe('group membership (T-512, ADR-0037)', () => {
  it('shows a hint linking to the groups page when the workspace has no groups yet', async () => {
    renderAt('/ssps/new');
    expect(await screen.findByRole('link', { name: 'SSP groups' })).toHaveAttribute('href', '/ssp-groups');
  });

  it('toggles group membership and persists it as metadata.props[name="groups"]', async () => {
    await createSspGroup({ uuid: 'g1', title: 'Berlin Site' });
    await createSspGroup({ uuid: 'g2', title: 'Munich Site' });
    const user = userEvent.setup();
    renderAt('/ssps/new');

    await user.type(screen.getByTestId('md-title'), 'Grouped SSP');
    const checkboxes = await screen.findAllByTestId('ssp-group-membership-checkbox');
    expect(checkboxes).toHaveLength(2);
    await user.click(checkboxes[0]!); // Berlin Site (alphabetically first)

    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const rec = (await sspRepo().getAll())[0]!;
    expect(rec.artifact.metadata.props).toEqual([{ name: 'groups', value: 'g1', ns: TALOS_NS }]);
  });

  it('shows the resolved asset-type read-only when the loaded SSP has an inventory-item carrying one', async () => {
    const uuid = 'ssp-asset-type';
    await sspRepo().create({
      uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: {
        uuid,
        metadata: { title: 'Bootstrapped SSP', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        importProfile: { href: '' },
        systemCharacteristics: {
          systemIds: [{ id: 'sys-1' }],
          systemName: 'Sys',
          description: 'x',
          systemInformation: { informationTypes: [] },
          status: { state: 'operational' },
          authorizationBoundary: { description: 'x' },
        },
        systemImplementation: {
          users: [],
          components: [],
          inventoryItems: [
            { uuid: 'inv-1', description: 'x', props: [{ name: 'asset-type', value: 'router' }] },
          ],
        },
        controlImplementation: { description: 'x', implementedRequirements: [] },
      },
    });

    renderAt(`/ssps/${uuid}/edit`);
    expect(await screen.findByTestId('ssp-asset-type-readout')).toHaveTextContent('router');
  });
});

describe('apply to... propagation (T-512, ADR-0037)', () => {
  function renderWithToast(path: string) {
    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
            <Route path="/ssps/:uuid" element={<div data-testid="detail-landed" />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
  }

  const sharedCharacteristics: SystemSecurityPlan['systemCharacteristics'] = {
    systemIds: [{ id: 'sys-1' }],
    systemName: 'Sys',
    description: 'x',
    systemInformation: { informationTypes: [] },
    status: { state: 'operational' },
    authorizationBoundary: { description: 'x' },
  };

  const definedComponent = { uuid: 'cdcdcdcd-0000-4000-8000-00000000c001', type: 'software', title: 'Shared Firewall', description: 'x' };

  async function seedComponentDefinition() {
    await cdRepo().create({
      uuid: 'cdcdcdcd-0000-4000-8000-00000000cd01',
      type: 'componentDefinition',
      origin: 'user',
      artifact: {
        uuid: 'cdcdcdcd-0000-4000-8000-00000000cd01',
        metadata: { title: 'Shared CD', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        components: [definedComponent],
      },
    });
  }

  it('propagates a by-component status+description edit to another SSP in the same group', async () => {
    await createSspGroup({ uuid: 'g1', title: 'Berlin Site' });
    await seedComponentDefinition();

    const sourceSc = importComponentFromDefinition('cdcdcdcd-0000-4000-8000-00000000cd01', definedComponent);
    const sourceUuid = 'ssp-source';
    const source: SystemSecurityPlan = {
      uuid: sourceUuid,
      metadata: { title: 'Source SSP', version: '1.0.0', oscalVersion: '1.2.2', props: [{ name: 'groups', value: 'g1', ns: TALOS_NS }] },
      importProfile: { href: '' },
      systemCharacteristics: sharedCharacteristics,
      systemImplementation: { users: [], components: [sourceSc] },
      controlImplementation: {
        description: 'x',
        implementedRequirements: [
          {
            uuid: 'ir-1',
            controlId: 'CTRL-1',
            byComponents: [
              { uuid: 'bc-1', componentUuid: sourceSc.uuid, description: 'new description', implementationStatus: { state: 'planned', remarks: 'Next sprint.' } },
            ],
          },
        ],
      },
    };
    await sspRepo().create({ uuid: sourceUuid, type: 'systemSecurityPlan', origin: 'user', artifact: source });

    const targetSc = importComponentFromDefinition('cdcdcdcd-0000-4000-8000-00000000cd01', definedComponent);
    const targetUuid = 'ssp-target';
    const target: SystemSecurityPlan = {
      uuid: targetUuid,
      metadata: { title: 'Target SSP', version: '1.0.0', oscalVersion: '1.2.2', props: [{ name: 'groups', value: 'g1', ns: TALOS_NS }] },
      importProfile: { href: '' },
      systemCharacteristics: sharedCharacteristics,
      systemImplementation: { users: [], components: [targetSc] },
      controlImplementation: {
        description: 'x',
        implementedRequirements: [{ uuid: 'ir-2', controlId: 'CTRL-1', byComponents: [{ uuid: 'bc-2', componentUuid: targetSc.uuid, description: '' }] }],
      },
    };
    await sspRepo().create({ uuid: targetUuid, type: 'systemSecurityPlan', origin: 'user', artifact: target });

    const user = userEvent.setup();
    renderWithToast(`/ssps/${sourceUuid}/edit`);
    await waitFor(() => expect(screen.getByTestId('md-title')).toHaveValue('Source SSP'));

    await user.click(screen.getByTestId('tab-control-implementation'));
    await user.click(screen.getByTestId('ir-summary'));
    await user.click(await screen.findByTestId('apply-to-scope-button'));

    // It asks first; "Cancel" changes nothing (ADR-0037 §5a).
    expect(await screen.findByTestId('apply-to-change')).toHaveTextContent('Target SSP');
    await user.click(screen.getByTestId('apply-to-cancel'));
    expect(screen.queryByTestId('apply-to-preview')).toBeNull();
    expect((await sspRepo().get(targetUuid))!.artifact).toEqual(target);
    await user.click(screen.getByTestId('apply-to-scope-button'));
    await user.click(await screen.findByTestId('apply-to-confirm'));
    await waitFor(() => expect(screen.getByTestId('toast')).toHaveTextContent('Applied to 1 SSP(s).'));

    const rec = (await sspRepo().get(targetUuid))!;
    const bc = rec.artifact.controlImplementation.implementedRequirements[0]!.byComponents![0]!;
    expect(bc.description).toBe('new description');
    expect(bc.implementationStatus).toEqual({ state: 'planned', remarks: 'Next sprint.' });
  });

  it('propagates a component import to another SSP in the same group', async () => {
    await createSspGroup({ uuid: 'g1', title: 'Berlin Site' });
    await seedComponentDefinition();

    const sourceSc = importComponentFromDefinition('cdcdcdcd-0000-4000-8000-00000000cd01', definedComponent);
    const sourceUuid = 'ssp-source-2';
    const source: SystemSecurityPlan = {
      uuid: sourceUuid,
      metadata: { title: 'Source SSP 2', version: '1.0.0', oscalVersion: '1.2.2', props: [{ name: 'groups', value: 'g1', ns: TALOS_NS }] },
      importProfile: { href: '' },
      systemCharacteristics: sharedCharacteristics,
      systemImplementation: { users: [], components: [sourceSc] },
      controlImplementation: { description: 'x', implementedRequirements: [] },
    };
    await sspRepo().create({ uuid: sourceUuid, type: 'systemSecurityPlan', origin: 'user', artifact: source });

    const targetUuid = 'ssp-target-2';
    const target: SystemSecurityPlan = {
      uuid: targetUuid,
      metadata: { title: 'Target SSP 2', version: '1.0.0', oscalVersion: '1.2.2', props: [{ name: 'groups', value: 'g1', ns: TALOS_NS }] },
      importProfile: { href: '' },
      systemCharacteristics: sharedCharacteristics,
      systemImplementation: { users: [], components: [] },
      controlImplementation: { description: 'x', implementedRequirements: [] },
    };
    await sspRepo().create({ uuid: targetUuid, type: 'systemSecurityPlan', origin: 'user', artifact: target });

    const user = userEvent.setup();
    renderWithToast(`/ssps/${sourceUuid}/edit`);
    await waitFor(() => expect(screen.getByTestId('md-title')).toHaveValue('Source SSP 2'));

    await user.click(screen.getByTestId('tab-implementation'));
    await user.click(screen.getByTestId('si-component-summary'));
    await user.click(await screen.findByTestId('apply-to-scope-button'));

    await waitFor(() => expect(screen.getByTestId('toast')).toHaveTextContent('Applied to 1 SSP(s).'));

    const rec = (await sspRepo().get(targetUuid))!;
    expect(rec.artifact.systemImplementation.components).toHaveLength(1);
    expect(rec.artifact.systemImplementation.components[0]!.title).toBe('Shared Firewall');
  });
});
