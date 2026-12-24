/**
 * Profile Groups and Modify tabs (ADR-0047 §6, PO Q4): Groups sets the merge structure (an imported
 * combine is kept and shown read-only) and, for custom, groups holding controls; Modify shows the resolved controls with their
 * params and alters, sets param values (select choices offered) and edits alters. Set-parameters and
 * alters outside the resolved set are listed and kept. Decision IDs: ADR-0047, ADR-0032.
 * Covers TEST-TAILOR-02.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';

const catalogUuid = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const profileUuid = '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e';
const resourceUuid = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f';

const catalog: Catalog = {
  uuid: catalogUuid,
  metadata: {
    title: 'Tailor Catalog',
    version: '1.0.0',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T00:00:00Z',
  },
  controls: [
    {
      id: 'ac-1',
      title: 'Policy',
      params: [
        {
          id: 'ac-1_prm_1',
          label: 'Frequency',
          select: { howMany: 'one', choice: ['monthly', 'yearly'] },
        },
      ],
      parts: [
        { id: 'ac-1_smt', name: 'statement', prose: 'Review {{ insert: param, ac-1_prm_1 }}.' },
        { id: 'ac-1_gdn', name: 'guidance', prose: 'Guidance text.' },
      ],
    },
    { id: 'ac-2', title: 'Accounts', params: [{ id: 'ac-2_prm_1', label: 'Account types' }] },
  ],
};

function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    uuid: profileUuid,
    metadata: {
      title: 'Tailored',
      version: '1.0.0',
      oscalVersion: '1.2.3',
      lastModified: '2026-12-01T00:00:00Z',
    },
    imports: [{ href: `#${resourceUuid}`, includeAll: {} }],
    merge: { asIs: true },
    modify: {
      setParameters: [
        { paramId: 'ac-1_prm_1', values: ['monthly'] },
        { paramId: 'orphan_prm', values: ['x'] },
      ],
      alters: [
        { controlId: 'ac-1', removes: [{ byName: 'guidance' }] },
        {
          controlId: 'gone-1',
          adds: [{ position: 'ending', parts: [{ name: 'item', prose: 'Lost' }] }],
        },
      ],
    },
    backMatter: {
      resources: [
        { uuid: resourceUuid, title: 'Tailor Catalog', documentIds: [{ identifier: catalogUuid }] },
      ],
    },
    ...overrides,
  };
}

const profileRepo = () => ArtifactRepository.forType<Profile>('profile');

async function seed(p: Profile = profile()) {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: catalogUuid,
    type: 'catalog',
    origin: 'user',
    artifact: catalog,
  });
  await profileRepo().create({ uuid: profileUuid, type: 'profile', origin: 'user', artifact: p });
}

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
          <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

async function saved(): Promise<Profile> {
  await waitFor(async () => {
    expect((await profileRepo().get(profileUuid))?.artifact.metadata.lastModified).not.toBe(
      '2026-12-01T00:00:00Z',
    );
  });
  return (await profileRepo().get(profileUuid))!.artifact;
}

async function openControl(
  panel: HTMLElement,
  id: string,
  user: ReturnType<typeof userEvent.setup>,
) {
  const row = within(panel)
    .getAllByTestId('modify-control')
    .find((r) => r.getAttribute('data-control-id') === id)!;
  await user.click(within(row).getByTestId('modify-control-toggle'));
  return row;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

afterEach(() => vi.restoreAllMocks());

describe('read page', () => {
  it('Groups shows the merge strategy and custom groups with their controls', async () => {
    await seed(
      profile({
        merge: {
          combine: { method: 'merge' },
          custom: {
            groups: [
              {
                id: 'g1',
                title: 'Core',
                insertControls: [{ includeControls: [{ withIds: ['ac-2'] }] }],
                groups: [{ title: 'Sub' }],
              },
            ],
          },
        },
      }),
    );
    renderAt(`/profiles/${profileUuid}?tab=grouping`);
    const panel = await screen.findByTestId('tabpanel-grouping');
    expect(within(panel).getByTestId('merge-structure-value')).toHaveTextContent(/custom/i);
    expect(within(panel).getByTestId('merge-combine-value')).toHaveTextContent('merge');
    const groups = within(panel).getAllByTestId('custom-group');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveTextContent('Core');
    expect(groups[0]).toHaveTextContent('Accounts');
  });

  it('Modify lists the resolved controls with params and alters, plus entries outside the set', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    expect(within(panel).getAllByTestId('modify-control')).toHaveLength(2);
    const row = await openControl(panel, 'ac-1', user);
    expect(within(row).getByTestId('modify-param')).toHaveTextContent('monthly');
    expect(within(row).getByTestId('alter-remove-item')).toHaveTextContent('guidance');
    expect(within(panel).getByTestId('modify-unknown-set-parameters')).toHaveTextContent(
      'orphan_prm',
    );
    expect(within(panel).getByTestId('modify-unknown-alters')).toHaveTextContent('gone-1');
    await user.type(within(panel).getByTestId('modify-filter'), 'accounts');
    expect(within(panel).getAllByTestId('modify-control')).toHaveLength(1);
  });
});

/** A group made in the editor: BSI's id form, plus the label typed (ADR-0062). */
const groupIdentity = (label?: string) => ({
  id: expect.stringMatching(/^_[0-9a-f-]{36}$/),
  props: [
    { name: 'alt-identifier', ns: BSI_PROPERTY_NS, value: expect.stringMatching(/^[0-9a-f-]{36}$/) },
    ...(label ? [{ name: 'label', ns: BSI_PROPERTY_NS, value: label }] : []),
  ],
});

describe('editor: Groups tab', () => {
  it('builds custom groups with controls and a sub-group, and offers no combine method (1.2.3)', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=grouping`);
    const panel = await screen.findByTestId('tabpanel-grouping');
    expect(within(panel).queryByTestId('merge-combine')).toBeNull();
    await user.click(within(panel).getByTestId('merge-structure-custom'));
    await user.click(within(panel).getByTestId('custom-group-add'));
    const group = within(panel).getByTestId('custom-group');
    await user.type(within(group).getByTestId('custom-group-title'), 'Core');
    await user.type(within(group).getByTestId('custom-group-label'), 'core');
    await user.click(within(group).getAllByTestId('control-checklist-checkbox')[1]!);
    await user.click(within(group).getByTestId('custom-group-add-sub'));
    await user.type(within(panel).getAllByTestId('custom-group-title')[1]!, 'Sub');
    await user.click(screen.getByTestId('save-profile'));
    const p = await saved();
    expect(p.merge).toEqual({
      custom: {
        groups: [
          {
            ...groupIdentity('core'),
            title: 'Core',
            insertControls: [{ includeControls: [{ withIds: ['ac-2'] }] }],
            groups: [{ title: 'Sub', ...groupIdentity() }],
          },
        ],
      },
    });
  });

  it('asks before leaving custom with groups, and keeps them on cancel', async () => {
    await seed(profile({ merge: { custom: { groups: [{ title: 'Keep me' }] } } }));
    const confirm = vi
      .spyOn(globalThis, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=grouping`);
    const panel = await screen.findByTestId('tabpanel-grouping');
    await user.click(within(panel).getByTestId('merge-structure-flat'));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(within(panel).getByTestId('merge-structure-custom')).toBeChecked();
    expect(within(panel).getByTestId('custom-group')).toBeInTheDocument();
    await user.click(within(panel).getByTestId('merge-structure-flat'));
    expect(within(panel).queryByTestId('custom-group')).toBeNull();
    await user.click(screen.getByTestId('save-profile'));
    expect((await saved()).merge).toEqual({ flat: {} });
  });

  it('removes a group', async () => {
    await seed(profile({ merge: { custom: { groups: [{ title: 'A' }, { title: 'B' }] } } }));
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=grouping`);
    const panel = await screen.findByTestId('tabpanel-grouping');
    await user.click(within(panel).getAllByTestId('custom-group-remove')[0]!);
    await user.click(screen.getByTestId('save-profile'));
    expect((await saved()).merge).toEqual({ custom: { groups: [{ title: 'B' }] } });
  });
});

describe('editor: Modify tab', () => {
  it('sets param values from the select choices and as free text', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    const ac1 = await openControl(panel, 'ac-1', user);
    const choice = within(ac1).getByTestId('modify-param-choice');
    expect([...choice.querySelectorAll('option')].map((o) => o.value)).toEqual([
      '',
      'monthly',
      'yearly',
    ]);
    await user.selectOptions(choice, 'yearly');
    const ac2 = await openControl(panel, 'ac-2', user);
    await user.type(within(ac2).getByTestId('modify-param-value'), 'admin, guest');
    await user.click(screen.getByTestId('save-profile'));
    const sp = (await saved()).modify?.setParameters;
    expect(sp).toEqual([
      { paramId: 'ac-1_prm_1', values: ['yearly'] },
      { paramId: 'orphan_prm', values: ['x'] },
      { paramId: 'ac-2_prm_1', values: ['admin', 'guest'] },
    ]);
  });

  it('a value set in a control row shows in the set-parameters list', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    const ac1 = await openControl(panel, 'ac-1', user);
    await user.selectOptions(within(ac1).getByTestId('modify-param-choice'), 'yearly');
    expect(within(panel).getAllByTestId('profile-sp-values')[0]).toHaveValue('yearly');
    expect(within(panel).getAllByTestId('profile-sp-unresolved')).toHaveLength(1);
  });

  it('adds every kind of item and removes by item and namespace; the list says what each does (ADR-0089)', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    const row = within(await openControl(panel, 'ac-1', user));
    await user.click(row.getByTestId('alter-remove-delete'));
    await user.selectOptions(row.getByTestId('alter-remove-kind'), 'by-item-name');
    await user.selectOptions(row.getByTestId('alter-remove-item-name'), 'prop');
    await user.type(row.getByTestId('alter-remove-ns'), 'https://example.org/ns');
    await user.click(row.getByTestId('alter-remove-add'));

    const kind = (k: string) => user.selectOptions(row.getByTestId('alter-add-kind'), k);
    await kind('prop');
    expect(row.getByTestId('alter-add-submit')).toBeDisabled();
    expect(within(row.getByTestId('alter-add-position')).getAllByRole('option')).toHaveLength(2);
    await user.type(row.getByTestId('alter-add-name'), 'tags');
    await user.type(row.getByTestId('alter-add-value'), 'a, b');
    await user.click(row.getByTestId('alter-add-submit'));
    await kind('link');
    await user.type(row.getByTestId('alter-add-href'), 'https://nist.gov/x');
    await user.type(row.getByTestId('alter-add-title'), 'NIST');
    await user.click(row.getByTestId('alter-add-submit'));
    await kind('param');
    await user.type(row.getByTestId('alter-add-name'), 'p2');
    await user.click(row.getByTestId('alter-add-submit'));
    await kind('title');
    expect(row.queryByTestId('alter-add-position')).not.toBeInTheDocument();
    await user.type(row.getByTestId('alter-add-title'), 'Renamed');
    await user.click(row.getByTestId('alter-add-submit'));

    expect(row.getByTestId('alter-remove-item')).toHaveTextContent('by-item-name: prop, by-ns: https://example.org/ns');
    expect(row.getAllByTestId('alter-add-item').map((e) => e.textContent)).toEqual([
      expect.stringContaining('tags = a, b'),
      expect.stringContaining('NIST'),
      expect.stringContaining('p2'),
      expect.stringContaining('Renamed'),
    ]);
    await user.click(screen.getByTestId('save-profile'));
    const profile = await saved();
    const alter = profile.modify!.alters!.find((a) => a.controlId === 'ac-1')!;
    expect(alter.removes).toEqual([{ byItemName: 'prop', byNs: 'https://example.org/ns' }]);
    const resource = profile.backMatter!.resources!.find((r) => r.rlinks?.[0]?.href === 'https://nist.gov/x')!;
    expect(alter.adds).toEqual([
      { position: 'ending', props: [{ name: 'tags', value: 'a, b' }] },
      { position: 'ending', links: [{ href: `#${resource.uuid}`, rel: 'reference', text: 'NIST' }] },
      { position: 'ending', params: [{ id: 'p2' }] },
      { title: 'Renamed' },
    ]);
  });

  it('adds and removes alters on a resolved control', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    const row = await openControl(panel, 'ac-1', user);
    await user.click(within(row).getByTestId('alter-remove-delete'));
    await user.selectOptions(within(row).getByTestId('alter-remove-kind'), 'by-id');
    await user.type(within(row).getByTestId('alter-remove-value'), 'ac-1_gdn');
    await user.click(within(row).getByTestId('alter-remove-add'));
    await user.selectOptions(within(row).getByTestId('alter-add-position'), 'after');
    await user.type(within(row).getByTestId('alter-add-by-id'), 'ac-1_smt');
    await user.type(within(row).getByTestId('alter-add-name'), 'item');
    await user.type(within(row).getByTestId('alter-add-prose'), 'Extra step.');
    await user.click(within(row).getByTestId('alter-add-submit'));
    expect(within(row).getAllByTestId('alter-add-item')).toHaveLength(1);
    await user.click(screen.getByTestId('save-profile'));
    const alters = (await saved()).modify?.alters;
    expect(alters).toEqual([
      {
        controlId: 'gone-1',
        adds: [{ position: 'ending', parts: [{ name: 'item', prose: 'Lost' }] }],
      },
      {
        controlId: 'ac-1',
        removes: [{ byId: 'ac-1_gdn' }],
        adds: [
          { position: 'after', byId: 'ac-1_smt', parts: [{ name: 'item', prose: 'Extra step.' }] },
        ],
      },
    ]);
  });

  it('keeps alters for controls outside the resolved set and can remove them', async () => {
    await seed();
    const user = userEvent.setup();
    renderAt(`/profiles/${profileUuid}/edit?tab=modify`);
    const panel = await screen.findByTestId('tabpanel-modify');
    const unknown = within(panel).getByTestId('modify-unknown-alters');
    expect(unknown).toHaveTextContent('gone-1');
    await user.click(within(unknown).getByTestId('alter-unknown-remove'));
    await user.click(screen.getByTestId('save-profile'));
    expect((await saved()).modify?.alters).toEqual([
      { controlId: 'ac-1', removes: [{ byName: 'guidance' }] },
    ]);
  });
});
