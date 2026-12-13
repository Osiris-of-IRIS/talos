/**
 * Full statement rendering in the UI (ADR-0051 §4/§5): <ControlDisplay full> shows the whole
 * statement with its items and param values / choices / placeholders and a param tooltip; the
 * compact form keeps the one-line 180-character statement. Read pages use the full form: catalog,
 * SSP requirement (with the requirement's own set-parameters) and component-definition requirement.
 * Decision IDs: ADR-0051, ADR-0016, ADR-0047. Covers TEST-PARAM-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ToastProvider } from '@/shared/toast';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { CatalogDetailPage } from '@/features/catalogs/CatalogDetailPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { createBlankSsp } from '@/features/ssps/blank';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ComponentDefinition } from '@/models/componentDefinition';

const control: Control = {
  id: 'ac-1',
  title: 'Policy',
  params: [
    { id: 'ac-1_who', label: 'responsible role' },
    {
      id: 'ac-1_freq',
      label: 'Frequency',
      select: { choice: ['monthly', 'yearly'] },
      constraints: [{ description: 'At most yearly' }],
    },
  ],
  parts: [
    {
      id: 'ac-1_smt',
      name: 'statement',
      prose: 'The organization **must**:',
      parts: [
        {
          id: 'ac-1_smt.a',
          name: 'item',
          props: [{ name: 'label', value: 'a.' }],
          prose: 'assign {{ insert: param, ac-1_who }};',
        },
        {
          id: 'ac-1_smt.b',
          name: 'item',
          props: [{ name: 'label', value: 'b.' }],
          prose: 'review it {{ insert: param, ac-1_freq }}.',
        },
      ],
    },
  ],
};

describe('<ControlDisplay>', () => {
  it('full: whole statement with labelled items, placeholder, choices and a param tooltip', () => {
    render(<ControlDisplay control={control} full />);
    const statement = screen.getByTestId('statement');
    expect(statement.querySelector('strong')).toHaveTextContent('must');
    const items = within(statement).getAllByTestId('statement-item');
    expect(items.map((i) => within(i).getByTestId('statement-item-label').textContent)).toEqual([
      'a.',
      'b.',
    ]);
    const params = within(statement).getAllByTestId('control-param');
    expect(params[0]).toHaveAttribute('data-param-state', 'placeholder');
    expect(params[0]).toHaveTextContent('< responsible role >');
    expect(params[1]).toHaveAttribute('data-param-state', 'choice');
    expect(params[1]).toHaveTextContent(/monthly \| yearly/);
    expect(params[1]!.getAttribute('title')).toContain('At most yearly');
  });

  it('full: requirement set-parameters fill the values', () => {
    render(
      <ControlDisplay
        control={control}
        full
        setParameters={[{ paramId: 'ac-1_freq', values: ['monthly'] }]}
      />,
    );
    const p = screen.getAllByTestId('control-param')[1]!;
    expect(p).toHaveAttribute('data-param-source', 'requirement');
    expect(p).toHaveTextContent('monthly');
  });

  it('compact (default): one line, no item list', () => {
    render(<ControlDisplay control={control} />);
    expect(screen.queryByTestId('statement')).toBeNull();
    expect(screen.getByTestId('control-statement')).toHaveTextContent('The organization');
  });
});

describe('read pages render the full statement', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });

  const catalogUuid = '5a5a5a5a-1111-4222-8333-444455556666';
  const resource = '6b6b6b6b-1111-4222-8333-444455556666';
  const catalog: Catalog = {
    uuid: catalogUuid,
    metadata: {
      title: 'Cat',
      version: '1',
      oscalVersion: '1.2.3',
      lastModified: '2026-12-01T00:00:00Z',
    },
    controls: [control],
  };

  function renderAt(path: string) {
    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/catalogs/:uuid" element={<CatalogDetailPage />} />
            <Route path="/ssps/:uuid" element={<SspDetailPage />} />
            <Route
              path="/component-definitions/:uuid"
              element={<ComponentDefinitionDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
  }

  async function seedCatalog() {
    await ArtifactRepository.forType<Catalog>('catalog').create({
      uuid: catalogUuid,
      type: 'catalog',
      origin: 'user',
      artifact: catalog,
    });
  }

  it('catalog Controls tab', async () => {
    await seedCatalog();
    renderAt(`/catalogs/${catalogUuid}?tab=controls`);
    const row = await screen.findByTestId('catalog-control');
    expect(within(row).getAllByTestId('statement-item')).toHaveLength(2);
  });

  it('SSP requirement, with the requirement own set-parameters', async () => {
    await seedCatalog();
    const s = createBlankSsp();
    const ssp: SystemSecurityPlan = {
      ...s,
      controlImplementation: {
        ...s.controlImplementation,
        implementedRequirements: [
          {
            uuid: '7c7c7c7c-1111-4222-8333-444455556666',
            controlId: 'ac-1',
            setParameters: [{ paramId: 'ac-1_who', values: ['ISB'] }],
          },
        ],
      },
      backMatter: {
        resources: [{ uuid: resource, title: 'Cat', documentIds: [{ identifier: catalogUuid }] }],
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
    const statement = await within(req).findByTestId('statement');
    const who = within(statement).getAllByTestId('control-param')[0]!;
    expect(who).toHaveTextContent('ISB');
    expect(who).toHaveAttribute('data-param-source', 'requirement');
  });

  it('component-definition requirement', async () => {
    await seedCatalog();
    const c = createBlankComponentDefinition();
    const cd: ComponentDefinition = {
      ...c,
      components: [
        {
          uuid: '8d8d8d8d-1111-4222-8333-444455556666',
          type: 'software',
          title: 'nginx',
          description: 'Web',
          controlImplementations: [
            {
              uuid: '9e9e9e9e-1111-4222-8333-444455556666',
              source: `#${resource}`,
              description: 'Impl',
              implementedRequirements: [
                {
                  uuid: 'afafafaf-1111-4222-8333-444455556666',
                  controlId: 'ac-1',
                  description: 'Done',
                  setParameters: [{ paramId: 'ac-1_freq', values: ['yearly'] }],
                },
              ],
            },
          ],
        },
      ],
      backMatter: {
        resources: [{ uuid: resource, title: 'Cat', documentIds: [{ identifier: catalogUuid }] }],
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
    const statement = await within(req).findByTestId('statement');
    expect(within(statement).getAllByTestId('control-param')[1]).toHaveTextContent('yearly');
  });
});
