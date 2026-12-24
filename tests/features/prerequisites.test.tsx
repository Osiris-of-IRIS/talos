/**
 * Prerequisites a selection lacks, in the profile editor and both ways of choosing in the profile assistant: named, added in one
 * click, and never in the way. In the fixture T.2 requires T.4, and T.4 requires T.5.
 * Decision IDs: ADR-0001, ADR-0097, ADR-0032. Covers TEST-PREREQ-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import fixture from '../data/catalog-bsi-attributes.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { updateUserSettings } from '@/data/userSettingsStore';
import { ProfileCreationAssistantPage } from '@/features/profiles/ProfileCreationAssistantPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import type { Catalog } from '@/models/catalog';
import type { Profile, ProfileImport } from '@/models/profile';

// adr_refs: ["ADR-0097"]

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({
    rows: [{ title: 'IT-Systeme', definition: '', typ: '', category: '', synonyms: '', parentUuid: undefined, uuid: 'it' }],
    fromCache: false,
  })),
}));

const { uuid, groups } = fixture.catalog;
const metadata = { title: fixture.catalog.metadata.title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-24T10:00:00Z' };
const profiles = () => ArtifactRepository.forType<Profile>('profile');
const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const resource = 'bbbbbbbb-0000-4000-8000-000000000097';

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await ArtifactRepository.forType<Catalog>('catalog').create({ uuid, type: 'catalog', origin: 'user', artifact: { uuid, metadata, groups } as unknown as Catalog });
});

async function store(n: number, imports: Partial<ProfileImport>[], source = uuid) {
  const artifact = {
    uuid: id(n),
    metadata: { ...metadata, title: `P${n}` },
    imports: imports.map((i) => ({ href: `#${resource}`, ...i })),
    merge: { asIs: true },
    backMatter: { resources: [{ uuid: resource, title: 'Source', documentIds: [{ identifier: source }] }] },
  } as Profile;
  await profiles().create({ uuid: id(n), type: 'profile', origin: 'user', artifact });
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profiles/assistant" element={<ProfileCreationAssistantPage />} />
        <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
        <Route path="/profiles/:uuid" element={<p data-testid="landed" />} />
      </Routes>
    </MemoryRouter>,
  );
}
const idsOf = async (uuid: string) => (await profiles().get(uuid))!.artifact.imports[0]!.includeControls![0]!.withIds;
const include = (...withIds: string[]): Partial<ProfileImport> => ({ includeControls: [{ withIds }] });

describe('profile editor', () => {
  const edit = async (n: number) => {
    open(`/profiles/${id(n)}/edit?tab=imports`);
    await screen.findAllByTestId('profile-import-include-checklist');
  };

  it('names what is missing with who requires it, and adds all of it at once', async () => {
    const user = userEvent.setup();
    await store(1, [include('T.1', 'T.2')]);
    await edit(1);
    const missing = screen.getAllByTestId('prerequisite');
    expect(missing).toHaveLength(2);
    expect(missing[0]).toHaveTextContent(/T\.4 .*T\.2/);
    expect(missing[1]).toHaveTextContent(/T\.5 .*T\.4/);
    await user.click(screen.getByTestId('prerequisites-add'));
    expect(screen.queryByTestId('prerequisites')).not.toBeInTheDocument();
    expect(screen.getByTestId('control-checklist-count')).toHaveFocus();
    await user.click(screen.getByTestId('save-profile'));
    await screen.findByTestId('landed');
    expect(await idsOf(id(1))).toEqual(['T.1', 'T.2', 'T.4', 'T.5']);
  });

  it('says nothing where nothing is missing, and can be saved in spite of it', async () => {
    const user = userEvent.setup();
    await store(1, [include('T.1')]);
    await edit(1);
    expect(screen.queryByTestId('prerequisites')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Encrypt disks/ }));
    expect(screen.getByTestId('prerequisites')).toBeInTheDocument();
    await user.click(screen.getByTestId('save-profile'));
    await screen.findByTestId('landed');
    expect(await idsOf(id(1))).toEqual(['T.1', 'T.2']);
  });

  it('counts what another import brings, and respects what this one excludes', async () => {
    await store(1, [include('T.2'), include('T.4', 'T.5')]);
    await store(2, [{ ...include('T.2'), excludeControls: [{ withIds: ['T.4'] }] }]);
    await edit(1);
    expect(screen.queryByTestId('prerequisites')).not.toBeInTheDocument();
    document.body.innerHTML = '';
    await edit(2);
    expect(screen.queryByTestId('prerequisites')).not.toBeInTheDocument();
  });

  it('names one that the source does not have, without a button for it', async () => {
    await store(1, [include('T.2')]);
    await store(2, [include('T.2')], id(1));
    await edit(2);
    expect(screen.getByTestId('prerequisites-unavailable')).toHaveTextContent('Shield cables');
    expect(screen.queryByTestId('prerequisites-add')).not.toBeInTheDocument();
  });
});

describe('assistant', () => {
  async function start(user: ReturnType<typeof userEvent.setup>) {
    await updateUserSettings({ creator: { name: 'Jane', email: 'jane@example.com', uuid: '' } });
    open('/profiles/assistant');
    await user.type(screen.getByTestId('md-title'), 'P');
    await user.type(screen.getByTestId('md-remarks-textarea'), 'R');
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Catalog with');
    await user.click(await screen.findByText('Catalog with BSI attributes'));
  }
  async function create(user: ReturnType<typeof userEvent.setup>) {
    await waitFor(() => expect(screen.getByTestId('profile-assistant-create')).toBeEnabled());
    await user.click(screen.getByTestId('profile-assistant-create'));
    await screen.findByTestId('landed');
    return idsOf((await profiles().getAll())[0]!.uuid);
  }

  it('specific controls: adds them to the selection', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-by-id'));
    await user.click(screen.getByRole('checkbox', { name: /Encrypt disks/ }));
    await user.click(screen.getByTestId('prerequisites-add'));
    expect(await create(user)).toEqual(['T.2', 'T.4', 'T.5']);
  });

  it('target objects: a checkbox takes them along, whatever is chosen next', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-target-object'));
    await user.click(await screen.findByRole('button', { name: 'IT-Systeme' }));
    await user.click(screen.getByRole('checkbox', { name: /^Normal/ }));
    const notice = screen.getByTestId('prerequisites');
    await user.click(within(notice).getByRole('checkbox'));
    await user.click(screen.getByRole('checkbox', { name: /^Normal/ }));
    await user.click(screen.getByRole('checkbox', { name: /^Normal/ }));
    expect(within(screen.getByTestId('prerequisites')).getByRole('checkbox')).toBeChecked();
    expect(await create(user)).toEqual(['T.1', 'T.2', 'T.3', 'T.4', 'T.5']);
  });

  it('target objects: without the checkbox they stay out', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-target-object'));
    await user.click(await screen.findByRole('button', { name: 'IT-Systeme' }));
    await user.click(screen.getByRole('checkbox', { name: /^Normal/ }));
    expect(await create(user)).toEqual(['T.1', 'T.2', 'T.3']);
  });
});
