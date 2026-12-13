/**
 * SSP parameter editing per by-component (ADR-0051 §6/§8): params with a value from the profile or
 * catalog are read-only; open params get a dropdown (one choice), checkboxes (several) or a text
 * field; values are saved to the by-component's set-parameters; an imported out-of-range value stays
 * selected and is marked; the read page shows the by-component's statement with its values.
 * Decision IDs: ADR-0051, ADR-0050, ADR-0047. Covers TEST-SSPPARAM-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan, ByComponent } from '@/models/ssp';

const catalogUuid = '1a2b3c4d-1111-4222-8333-444455556666';
const profileUuid = '2b3c4d5e-1111-4222-8333-444455556666';
const catRes = '3c4d5e6f-1111-4222-8333-444455556666';
const profRes = '4d5e6f70-1111-4222-8333-444455556666';
const componentUuid = '5e6f7081-1111-4222-8333-444455556666';

const catalog: Catalog = {
  uuid: catalogUuid,
  metadata: {
    title: 'C',
    version: '1',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T00:00:00Z',
  },
  controls: [
    {
      id: 'ac-1',
      title: 'Policy',
      params: [
        { id: 'p-fixed', label: 'standard' },
        { id: 'p-one', label: 'frequency', select: { choice: ['monthly', 'yearly'] } },
        {
          id: 'p-many',
          label: 'scopes',
          select: { howMany: 'one-or-more', choice: ['servers', 'clients', 'network'] },
        },
        { id: 'p-free', label: 'responsible role' },
      ],
      parts: [
        {
          id: 'ac-1_smt',
          name: 'statement',
          prose:
            'Follow {{ insert: param, p-fixed }}, review {{ insert: param, p-one }} for {{ insert: param, p-many }}, owned by {{ insert: param, p-free }}.',
        },
      ],
    },
  ],
};

const profile: Profile = {
  uuid: profileUuid,
  metadata: {
    title: 'P',
    version: '1',
    oscalVersion: '1.2.3',
    lastModified: '2026-12-01T00:00:00Z',
  },
  imports: [{ href: `#${catRes}`, includeAll: {} }],
  modify: { setParameters: [{ paramId: 'p-fixed', values: ['BSI Grundschutz++'] }] },
  backMatter: {
    resources: [{ uuid: catRes, title: 'C', documentIds: [{ identifier: catalogUuid }] }],
  },
};

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

async function seed(bc: Partial<ByComponent> = {}) {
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
  const s = createBlankSsp();
  const ssp: SystemSecurityPlan = {
    ...s,
    metadata: { ...s.metadata, title: 'SSP', lastModified: '2026-12-01T00:00:00Z' },
    importProfile: { href: `#${profRes}` },
    systemImplementation: {
      ...s.systemImplementation,
      components: [
        {
          uuid: componentUuid,
          type: 'software',
          title: 'nginx',
          description: 'Web',
          status: { state: 'operational' },
        },
      ],
    },
    controlImplementation: {
      ...s.controlImplementation,
      implementedRequirements: [
        {
          uuid: '6f708192-1111-4222-8333-444455556666',
          controlId: 'ac-1',
          setParameters: [{ paramId: 'p-free', values: ['CISO'] }],
          byComponents: [
            {
              uuid: '708192a3-1111-4222-8333-444455556666',
              componentUuid,
              description: 'Done',
              ...bc,
            },
          ],
        },
      ],
    },
    backMatter: {
      resources: [{ uuid: profRes, title: 'P', documentIds: [{ identifier: profileUuid }] }],
    },
  };
  await sspRepo().create({
    uuid: s.uuid,
    type: 'systemSecurityPlan',
    origin: 'user',
    artifact: ssp,
  });
  return s.uuid;
}

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

const paramRow = (scope: HTMLElement, id: string) =>
  within(scope)
    .getAllByTestId('bc-param')
    .find((r) => r.getAttribute('data-param-id') === id)!;

async function openBcParams(user: ReturnType<typeof userEvent.setup>, uuid: string) {
  renderAt(`/ssps/${uuid}/edit?tab=control-implementation`);
  await user.click(await screen.findByTestId('ir-summary'));
  const bc = screen.getByTestId('bc-row');
  await within(bc).findAllByTestId('bc-param');
  return bc;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('SSP editor: by-component parameters', () => {
  it('lists the params; a profile value is read-only, open params get the matching input', async () => {
    const uuid = await seed();
    const user = userEvent.setup();
    const bc = await openBcParams(user, uuid);
    const fixedRow = paramRow(bc, 'p-fixed');
    expect(within(fixedRow).getByTestId('bc-param-fixed')).toHaveTextContent('BSI Grundschutz++');
    expect(within(fixedRow).queryByRole('textbox')).toBeNull();
    const oneSelect = within(paramRow(bc, 'p-one')).getByTestId('bc-param-choice');
    expect([...oneSelect.querySelectorAll('option')].map((o) => o.value)).toEqual([
      '',
      'monthly',
      'yearly',
    ]);
    expect(within(paramRow(bc, 'p-many')).getAllByTestId('bc-param-checkbox')).toHaveLength(3);
    const freeInput = within(paramRow(bc, 'p-free')).getByTestId('bc-param-text');
    expect(freeInput).toHaveAttribute('placeholder', 'CISO');
  });

  it('saves the values to the by-component and previews them in its statement', async () => {
    const uuid = await seed();
    const user = userEvent.setup();
    const bc = await openBcParams(user, uuid);
    await user.selectOptions(
      within(paramRow(bc, 'p-one')).getByTestId('bc-param-choice'),
      'yearly',
    );
    const boxes = within(paramRow(bc, 'p-many')).getAllByTestId('bc-param-checkbox');
    await user.click(boxes[0]!);
    await user.click(boxes[2]!);
    await user.type(within(paramRow(bc, 'p-free')).getByTestId('bc-param-text'), 'Web team');
    const preview = within(bc).getByTestId('bc-statement');
    const params = within(preview).getAllByTestId('control-param');
    expect(params.map((p) => p.textContent)).toEqual([
      'BSI Grundschutz++',
      'yearly',
      'servers, network',
      'Web team',
    ]);
    expect(params[1]).toHaveAttribute('data-param-source', 'by-component');
    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(async () => {
      const saved = (await sspRepo().get(uuid))!.artifact;
      expect(
        saved.controlImplementation.implementedRequirements[0]!.byComponents![0]!.setParameters,
      ).toEqual([
        { paramId: 'p-one', values: ['yearly'] },
        { paramId: 'p-many', values: ['servers', 'network'] },
        { paramId: 'p-free', values: ['Web team'] },
      ]);
    });
  });

  it('clearing a value removes the entry', async () => {
    const uuid = await seed({ setParameters: [{ paramId: 'p-one', values: ['monthly'] }] });
    const user = userEvent.setup();
    const bc = await openBcParams(user, uuid);
    await user.selectOptions(within(paramRow(bc, 'p-one')).getByTestId('bc-param-choice'), '');
    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(async () => {
      const saved = (await sspRepo().get(uuid))!.artifact;
      expect(
        saved.controlImplementation.implementedRequirements[0]!.byComponents![0]!.setParameters,
      ).toBeUndefined();
    });
  });

  it('keeps and marks an imported value that is not one of the choices', async () => {
    const uuid = await seed({ setParameters: [{ paramId: 'p-one', values: ['weekly'] }] });
    const user = userEvent.setup();
    const bc = await openBcParams(user, uuid);
    const row = paramRow(bc, 'p-one');
    expect(within(row).getByTestId('bc-param-choice')).toHaveValue('weekly');
    expect(within(row).getByTestId('bc-param-not-a-choice')).toBeInTheDocument();
  });
});

describe('SSP read page', () => {
  it('shows each by-component that sets params with its own statement', async () => {
    const uuid = await seed({ setParameters: [{ paramId: 'p-one', values: ['monthly'] }] });
    renderAt(`/ssps/${uuid}?tab=control-implementation`);
    const bc = await screen.findByTestId('ssp-by-component');
    const statement = await within(bc).findByTestId('ssp-by-component-statement');
    const params = within(statement).getAllByTestId('control-param');
    expect(params[1]).toHaveTextContent('monthly');
    expect(params[1]).toHaveAttribute('data-param-source', 'by-component');
    expect(params[3]).toHaveTextContent('CISO');
    expect(params[3]).toHaveAttribute('data-param-source', 'requirement');
  });
});
