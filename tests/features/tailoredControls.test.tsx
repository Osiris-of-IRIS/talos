/**
 * Tailored controls in the UI (ADR-0050 §4/§5): the profile Modify tab shows each control as
 * tailored (parts added by the profile marked, removed items listed) and warns about unmatched
 * alters/set-parameters (logged with ADR-0050); SSP and component-definition views show the
 * profile's parameter values through their import profile / source.
 * Decision IDs: ADR-0050, ADR-0047, ADR-0016. Covers TEST-MODIFY-03.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { ProfileDetailPage } from '@/features/profiles/ProfileDetailPage';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { createBlankSsp } from '@/features/ssps/blank';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ComponentDefinition } from '@/models/componentDefinition';

const catalogUuid = 'c0c0c0c0-1111-4222-8333-444455556666';
const profileUuid = 'a0a0a0a0-1111-4222-8333-444455556666';
const catResource = 'd1d1d1d1-1111-4222-8333-444455556666';
const profResource = 'e1e1e1e1-1111-4222-8333-444455556666';

const catalog: Catalog = {
  uuid: catalogUuid,
  metadata: {
    title: 'Cat',
    version: '1',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T00:00:00Z',
  },
  controls: [
    {
      id: 'ac-1',
      title: 'Policy',
      params: [{ id: 'ac-1_prm_1', label: 'Frequency' }],
      parts: [
        {
          id: 'ac-1_smt',
          name: 'statement',
          prose: 'Review the policy {{ insert: param, ac-1_prm_1 }}.',
        },
        { id: 'ac-1_gdn', name: 'guidance', prose: 'Original guidance.' },
      ],
    },
  ],
};

const profile: Profile = {
  uuid: profileUuid,
  metadata: {
    title: 'Tailored',
    version: '1',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T00:00:00Z',
  },
  imports: [{ href: `#${catResource}`, includeAll: {} }],
  merge: { asIs: true },
  modify: {
    setParameters: [{ paramId: 'ac-1_prm_1', values: ['quarterly'] }],
    alters: [
      {
        controlId: 'ac-1',
        removes: [{ byName: 'guidance' }],
        adds: [
          { position: 'ending', parts: [{ name: 'guidance', prose: 'Profile guidance.' }] },
          { position: 'after', byId: 'missing-part', parts: [{ name: 'x' }] },
        ],
      },
    ],
  },
  backMatter: {
    resources: [{ uuid: catResource, title: 'Cat', documentIds: [{ identifier: catalogUuid }] }],
  },
};

async function seed() {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: catalogUuid,
    type: 'catalog',
    origin: 'user',
    artifact: catalog,
  });
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid: profileUuid,
    type: 'profile',
    origin: 'user',
    artifact: profile,
  });
}

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profiles/:uuid" element={<ProfileDetailPage />} />
          <Route path="/profiles/:uuid/edit" element={<ProfileEditorPage />} />
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.restoreAllMocks());

async function openAc1(user: ReturnType<typeof userEvent.setup>) {
  const panel = await screen.findByTestId('tabpanel-modify');
  const row = within(panel).getAllByTestId('modify-control')[0]!;
  await user.click(within(row).getByTestId('modify-control-toggle'));
  return { panel, row };
}

describe('profile Modify tab shows the tailored control', () => {
  it.each(['/profiles/%s?tab=modify', '/profiles/%s/edit?tab=modify'])('%s', async (pattern) => {
    await seed();
    const user = userEvent.setup();
    renderAt(pattern.replace('%s', profileUuid));
    const { row } = await openAc1(user);
    // Full statement since ADR-0051: the profile value fills the param.
    expect(within(row).getByTestId('statement')).toHaveTextContent('quarterly');
    const parts = within(row).getByTestId('modify-tailored-parts');
    expect(
      within(parts)
        .getAllByTestId('modify-part')
        .map((p) => p.textContent),
    ).toEqual([
      expect.stringContaining('Review the policy'),
      expect.stringContaining('Profile guidance.'),
    ]);
    expect(within(parts).getAllByTestId('modify-part-added')).toHaveLength(1);
    expect(within(row).getByTestId('modify-removed-item')).toHaveTextContent('guidance (ac-1_gdn)');
  });

  it('warns about unmatched alters and logs them once', async () => {
    await seed();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderAt(`/profiles/${profileUuid}?tab=modify`);
    const diag = await screen.findByTestId('modify-diagnostics');
    expect(within(diag).getAllByTestId('modify-diagnostic')).toHaveLength(1);
    expect(diag).toHaveTextContent('missing-part');
    const logged = () =>
      warn.mock.calls.map((c) => JSON.stringify(c)).filter((s) => s.includes('profile_modify_unmatched'));
    // The log comes from an effect, which can run after the warning box is on screen.
    await waitFor(() => expect(logged()).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toContain('ADR-0050');
  });
});

describe('SSP and component-definition views use the tailored control', () => {
  it('SSP control implementation shows the profile value', async () => {
    await seed();
    const s = createBlankSsp();
    const ssp: SystemSecurityPlan = {
      ...s,
      importProfile: { href: `#${profResource}` },
      controlImplementation: {
        ...s.controlImplementation,
        implementedRequirements: [
          { uuid: 'f1f1f1f1-1111-4222-8333-444455556666', controlId: 'ac-1' },
        ],
      },
      backMatter: {
        resources: [
          { uuid: profResource, title: 'Tailored', documentIds: [{ identifier: profileUuid }] },
        ],
      },
    };
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
      uuid: s.uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: ssp,
    });
    renderAt(`/ssps/${s.uuid}?tab=control-implementation`);
    const req = await screen.findByTestId('ssp-requirement');
    expect((await within(req).findAllByTestId('control-param'))[0]).toHaveTextContent('quarterly');
  });

  it('component-definition with a profile source shows the profile value', async () => {
    await seed();
    const c = createBlankComponentDefinition();
    const cd: ComponentDefinition = {
      ...c,
      components: [
        {
          uuid: 'a2a2a2a2-1111-4222-8333-444455556666',
          type: 'software',
          title: 'nginx',
          description: 'Web',
          controlImplementations: [
            {
              uuid: 'b2b2b2b2-1111-4222-8333-444455556666',
              source: `#${profResource}`,
              description: 'Impl',
              implementedRequirements: [
                {
                  uuid: 'c2c2c2c2-1111-4222-8333-444455556666',
                  controlId: 'ac-1',
                  description: 'Done',
                },
              ],
            },
          ],
        },
      ],
      backMatter: {
        resources: [
          { uuid: profResource, title: 'Tailored', documentIds: [{ identifier: profileUuid }] },
        ],
      },
    };
    await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({
      uuid: c.uuid,
      type: 'componentDefinition',
      origin: 'user',
      artifact: cd,
    });
    const user = userEvent.setup();
    renderAt(`/component-definitions/${c.uuid}?tab=components`);
    await user.click(await screen.findByTestId('compdef-component-summary'));
    const req = await screen.findByTestId('compdef-requirement');
    expect((await within(req).findAllByTestId('control-param'))[0]).toHaveTextContent('quarterly');
  });
});
