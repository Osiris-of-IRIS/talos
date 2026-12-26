/**
 * Common artifact page (ADR-0047 §1/§2/§4): every read page and editor has Metadata first and
 * Back-Matter last with the type's own tabs between, opens on Metadata, deep-links by `?tab=`,
 * shows the full metadata and back-matter, an empty-state note in empty tabs, list counts in the
 * labels, and (editors) the save button and compliance panel on every tab.
 * Decision IDs: ADR-0047, ADR-0009, ADR-0012, ADR-0111. Covers TEST-ARTPAGE-01, TEST-BACKMATTER-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { ComponentDefinitionEditorPage } from '@/features/componentDefinitions/ComponentDefinitionEditorPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { createBlankProfile } from '@/features/profiles/blank';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Profile } from '@/models/profile';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Metadata, BackMatter } from '@/models/oscalBase';

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  // The editors' compliance panel is for OSCAL experts (ADR-0066).
  _resetUserSettingsForTests();
  await updateUserSettings({ expert: { showOscalDetails: true } });
});

const partyUuid = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

const richMetadata = (title: string): Metadata => ({
  title,
  published: '2026-11-01T08:00:00Z',
  lastModified: '2026-12-01T08:00:00Z',
  version: '3.1.0',
  oscalVersion: '1.2.3',
  documentIds: [{ scheme: 'http://www.ietf.org/rfc/rfc9562', identifier: 'doc-id-42' }],
  props: [{ name: 'keywords', value: 'ISMS', ns: 'https://bsi.bund.de/ns/sdt' }],
  links: [{ href: 'https://example.org/about', text: 'About page' }],
  roles: [{ id: 'creator', title: 'Creator' }],
  parties: [
    { uuid: partyUuid, type: 'person', name: 'Ada Lovelace', emailAddresses: ['ada@example.org'] },
  ],
  responsibleParties: [{ roleId: 'creator', partyUuids: [partyUuid] }],
  revisions: [{ version: '3.0.0', title: 'Previous release' }],
  remarks: 'Metadata <img src=x onerror="alert(1)"> remarks',
});

const richBackMatter: BackMatter = {
  resources: [
    {
      uuid: '4d5e6f70-8a9b-4cad-8ebf-0a1b2c3d4e5f',
      title: 'Policy PDF',
      description: 'The signed policy.',
      documentIds: [{ identifier: 'res-doc-1' }],
      rlinks: [{ href: 'https://example.org/policy.pdf', mediaType: 'application/pdf' }],
      citation: { text: 'Policy, 2026' },
    },
    {
      uuid: '5e6f7081-9aab-4cbd-8fcf-1a2b3c4d5e6f',
      title: 'Embedded file',
      base64: { filename: 'note.txt', mediaType: 'text/plain', value: 'aGVsbG8gd29ybGQ=' },
    },
  ],
};

async function seedProfile(withContent = true) {
  const p = createBlankProfile();
  const artifact: Profile = withContent
    ? { ...p, metadata: richMetadata('Rich Profile'), backMatter: richBackMatter }
    : { ...p, metadata: { ...p.metadata, title: 'Empty Profile' } };
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid: p.uuid,
    type: 'profile',
    origin: 'user',
    artifact,
  });
  return p.uuid;
}

async function seedCdef() {
  const c = createBlankComponentDefinition();
  await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({
    uuid: c.uuid,
    type: 'componentDefinition',
    origin: 'user',
    artifact: {
      ...c,
      metadata: { ...c.metadata, title: 'Cdef' },
      components: [
        {
          uuid: '6f708192-abbc-4cde-8f0a-2b3c4d5e6f70',
          type: 'software',
          title: 'nginx',
          description: 'Web server',
        },
      ],
      capabilities: [
        {
          uuid: '708192a3-bccd-4def-8a1b-3c4d5e6f7081',
          name: 'Web hosting',
          description: 'Hosts websites',
        },
      ],
    },
  });
  return c.uuid;
}

async function seedSsp() {
  const s = createBlankSsp();
  await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
    uuid: s.uuid,
    type: 'systemSecurityPlan',
    origin: 'user',
    artifact: { ...s, metadata: { ...s.metadata, title: 'SSP' } },
  });
  return s.uuid;
}

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profiles/new" element={<ProfileEditorPage />} />
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
          <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
          <Route path="/component-definitions/new" element={<ComponentDefinitionEditorPage />} />
          <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
          <Route
            path="/component-definitions/:uuid/edit"
            element={<ComponentDefinitionEditorPage />}
          />
          <Route path="/ssps/new" element={<SspEditorPage />} />
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

const tabIds = () => screen.getAllByRole('tab').map((t) => t.getAttribute('data-testid'));

const PROFILE_TABS = [
  'tab-metadata',
  'tab-imports',
  'tab-grouping',
  'tab-modify',
  'tab-back-matter',
];
const CDEF_TABS = [
  'tab-metadata',
  'tab-imports',
  'tab-components',
  'tab-capabilities',
  'tab-back-matter',
];
const SSP_TABS = [
  'tab-metadata',
  'tab-import-profile',
  'tab-characteristics',
  'tab-implementation',
  'tab-control-implementation',
  'tab-back-matter',
];

describe('tab sets per type (read pages and editors)', () => {
  it('profile read page and editor', async () => {
    const uuid = await seedProfile();
    const { unmount } = renderAt(`/profiles/${uuid}`);
    await screen.findByTestId('profile-detail');
    expect(tabIds()).toEqual(PROFILE_TABS);
    expect(screen.getByTestId('tab-metadata')).toHaveAttribute('aria-selected', 'true');
    unmount();
    renderAt(`/profiles/${uuid}/edit`);
    await screen.findByTestId('profile-editor');
    expect(tabIds()).toEqual(PROFILE_TABS);
    expect(screen.getByTestId('md-title')).toBeVisible();
  });

  it('component-definition read page and editor', async () => {
    const uuid = await seedCdef();
    const { unmount } = renderAt(`/component-definitions/${uuid}`);
    await screen.findByTestId('compdef-detail');
    expect(tabIds()).toEqual(CDEF_TABS);
    expect(screen.getByTestId('tab-components')).toHaveTextContent('(1)');
    expect(screen.getByTestId('tab-capabilities')).toHaveTextContent('(1)');
    unmount();
    renderAt(`/component-definitions/${uuid}/edit`);
    await screen.findByTestId('compdef-editor');
    expect(tabIds()).toEqual(CDEF_TABS);
  });

  it('SSP read page and editor', async () => {
    const uuid = await seedSsp();
    const { unmount } = renderAt(`/ssps/${uuid}`);
    await screen.findByTestId('ssp-detail');
    expect(tabIds()).toEqual(SSP_TABS);
    unmount();
    renderAt(`/ssps/${uuid}/edit`);
    await screen.findByTestId('ssp-editor');
    expect(tabIds()).toEqual(SSP_TABS);
  });

  it('new-artifact editors have the same tabs', async () => {
    const { unmount } = renderAt('/profiles/new');
    await screen.findByTestId('profile-editor');
    expect(tabIds()).toEqual(PROFILE_TABS);
    unmount();
    renderAt('/component-definitions/new');
    await screen.findByTestId('compdef-editor');
    expect(tabIds()).toEqual(CDEF_TABS);
  });
});

describe('metadata view', () => {
  it('shows every metadata field, markup-safe', async () => {
    const uuid = await seedProfile();
    renderAt(`/profiles/${uuid}`);
    const view = await screen.findByTestId('metadata-view');
    expect(within(view).getByTestId('metadata-version')).toHaveTextContent('3.1.0');
    expect(within(view).getByTestId('metadata-oscal-version')).toHaveTextContent('1.2.3');
    expect(within(view).getByTestId('metadata-published')).toBeInTheDocument();
    expect(within(view).getByTestId('metadata-last-modified')).toBeInTheDocument();
    expect(within(view).getByTestId('metadata-document-ids')).toHaveTextContent('doc-id-42');
    expect(within(view).getByTestId('metadata-keywords')).toHaveTextContent('ISMS');
    expect(within(view).getByTestId('metadata-props')).toHaveTextContent('keywords');
    expect(within(view).getByRole('link', { name: 'About page' })).toHaveAttribute(
      'href',
      'https://example.org/about',
    );
    expect(within(view).getByTestId('metadata-roles')).toHaveTextContent('Creator');
    expect(within(view).getByTestId('metadata-parties')).toHaveTextContent('Ada Lovelace');
    expect(within(view).getByTestId('metadata-parties')).toHaveTextContent('ada@example.org');
    expect(within(view).getByTestId('metadata-responsible-parties')).toHaveTextContent(
      'Ada Lovelace',
    );
    expect(within(view).getByTestId('metadata-revisions')).toHaveTextContent('Previous release');
    expect(within(view).getByTestId('metadata-remarks')).toBeInTheDocument();
    expect(view.querySelector('img')).toBeNull();
  });
});

describe('back-matter view', () => {
  it('an entry that names a document of the workspace leads to it (TEST-BACKMATTER-02)', async () => {
    const target = await seedProfile(false);
    const ssp = createBlankSsp();
    const artifact = { ...ssp, backMatter: { resources: [{ uuid: '4d5e6f70-8a9b-4cad-8ebf-0a1b2c3d4e60', title: 'Baseline', documentIds: [{ identifier: target }] }, ...richBackMatter.resources!] } };
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact });
    renderAt(`/ssps/${ssp.uuid}?tab=back-matter`);
    const line = await screen.findByTestId('back-matter-document');
    expect(line).toHaveTextContent('Profile');
    expect(within(line).getByRole('link', { name: 'Empty Profile' })).toHaveAttribute('href', `/profiles/${target}`);
    expect(screen.getAllByTestId('back-matter-document')).toHaveLength(1);
  });

  it('lists resources with description, ids, rlinks, citation and embedded file info', async () => {
    const uuid = await seedProfile();
    const user = userEvent.setup();
    renderAt(`/profiles/${uuid}`);
    await screen.findByTestId('profile-detail');
    expect(screen.getByTestId('tab-back-matter')).toHaveTextContent('(2)');
    await user.click(screen.getByTestId('tab-back-matter'));
    const view = screen.getByTestId('back-matter-view');
    const items = within(view).getAllByTestId('back-matter-resource');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('The signed policy.')).toBeInTheDocument();
    expect(within(items[0]!).getByText(/res-doc-1/)).toBeInTheDocument();
    const link = within(items[0]!).getByRole('link', { name: /policy\.pdf/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(within(items[0]!).getByText(/Policy, 2026/)).toBeInTheDocument();
    expect(within(items[1]!).getByTestId('back-matter-base64')).toHaveTextContent('note.txt');
    expect(within(items[1]!).getByTestId('back-matter-base64')).toHaveTextContent('text/plain');
    expect(within(items[1]!).getByTestId('back-matter-base64')).toHaveTextContent('11');
  });

  it('shows an empty-state note when there are no resources', async () => {
    const uuid = await seedProfile(false);
    const user = userEvent.setup();
    renderAt(`/profiles/${uuid}`);
    await screen.findByTestId('profile-detail');
    expect(screen.getByTestId('tab-back-matter')).toHaveTextContent('(0)');
    await user.click(screen.getByTestId('tab-back-matter'));
    expect(screen.getByTestId('back-matter-empty')).toBeVisible();
  });
});

describe('empty tabs and deep links', () => {
  it('empty tabs are shown with a note', async () => {
    const uuid = await seedProfile(false);
    renderAt(`/profiles/${uuid}?tab=imports`);
    await screen.findByTestId('profile-detail');
    expect(screen.getByTestId('tab-imports')).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByTestId('tabpanel-imports')).getByTestId('tab-empty')).toBeVisible();
  });

  it('an editor opens the tab of a deep link', async () => {
    const uuid = await seedSsp();
    renderAt(`/ssps/${uuid}/edit?tab=back-matter`);
    await screen.findByTestId('ssp-editor');
    expect(screen.getByTestId('tab-back-matter')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('editors: save and compliance on every tab', () => {
  it('profile editor keeps save visible and the typed title after switching tabs', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/new');
    await screen.findByTestId('profile-editor');
    await user.type(screen.getByTestId('md-title'), 'Kept');
    for (const id of PROFILE_TABS) {
      await user.click(screen.getByTestId(id));
      expect(screen.getByTestId('save-profile')).toBeVisible();
      expect(screen.getByTestId('compliance-panel')).toBeVisible();
    }
    await user.click(screen.getByTestId('tab-metadata'));
    expect(screen.getByTestId('md-title')).toHaveValue('Kept');
  });

  it('SSP group membership is on the Metadata tab of the editor', async () => {
    const uuid = await seedSsp();
    renderAt(`/ssps/${uuid}/edit`);
    await screen.findByTestId('ssp-editor');
    expect(
      within(screen.getByTestId('tabpanel-metadata')).getByTestId('ssp-groups-fieldset'),
    ).toBeVisible();
  });
});
