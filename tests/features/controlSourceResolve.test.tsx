/**
 * Resolve… for a component's control-implementation source (ADR-0054 §2, follow-up 2026-12-14):
 * an unresolved source offers the shared Resolve reference dialog; the picked catalog's document-id
 * is written into the source's back-matter resource (links kept) and saved with the component
 * definition, after which the source resolves and its controls become pickable.
 * Covers TEST-REF-07.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ComponentDefinitionEditorPage } from '@/features/componentDefinitions/ComponentDefinitionEditorPage';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Catalog } from '@/models/catalog';

// adr_refs: ["ADR-0054", "ADR-0024", "ADR-0040"]

const RFC = 'https://www.ietf.org/rfc/rfc9562';
const CD = 'cdcdcdcd-7777-4777-8777-777777777777';
const CATALOG = 'cacacaca-7777-4777-8777-777777777777';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

async function seed(source: string, resourceTitle = 'A catalog from elsewhere') {
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: CATALOG,
    type: 'catalog',
    origin: 'user',
    artifact: {
      uuid: CATALOG,
      metadata: {
        title: 'Our catalog',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-01T00:00:00Z',
        documentIds: [{ scheme: RFC, identifier: 'doc-catalog' }],
      },
      controls: [{ id: 'X.1', title: 'Do X' }],
    } as Catalog,
  });
  await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({
    uuid: CD,
    type: 'componentDefinition',
    origin: 'user',
    artifact: {
      uuid: CD,
      metadata: { title: 'Firewall', version: '1', oscalVersion: '1.2.3', lastModified: '2020-01-01T00:00:00Z' },
      components: [
        {
          uuid: 'comp-1',
          type: 'software',
          title: 'Firewall',
          description: '',
          controlImplementations: [{ uuid: 'ci-1', source, description: '', implementedRequirements: [] }],
        },
      ],
      backMatter: { resources: [{ uuid: 'src-res', title: resourceTitle, rlinks: [{ href: 'catalogs/elsewhere.json' }] }] },
    } as ComponentDefinition,
  });
}

function renderEditor() {
  render(
    <MemoryRouter initialEntries={[`/component-definitions/${CD}/edit`]}>
      <Routes>
        <Route path="/component-definitions/:uuid/edit" element={<ComponentDefinitionEditorPage />} />
        <Route path="/component-definitions/:uuid" element={<div data-testid="detail-landed" />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function openComponent(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByTestId('tab-components'));
  await user.click(await screen.findByTestId('compdef-component-summary'));
}

describe('Resolve… for a control-implementation source', () => {
  it('binds an unresolved source to the picked catalog and saves it with the component definition', async () => {
    await act(async () => {
      await seed('#src-res');
    });
    const user = userEvent.setup();
    renderEditor();
    await openComponent(user);
    await user.click(await screen.findByTestId('ci-source-resolve'));
    const pick = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(pick).toHaveTextContent('Our catalog'));
    await user.selectOptions(pick, CATALOG);
    await user.click(screen.getByTestId('resolve-ref-pick-apply'));

    expect(await screen.findByTestId('ci-source-resolved')).toHaveTextContent('Our catalog');
    expect(screen.queryByTestId('ci-source-resolve')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('save-compdef'));
    await screen.findByTestId('detail-landed');
    const stored = (await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').get(CD))!.artifact;
    const ci = stored.components![0]!.controlImplementations![0]!;
    expect(ci.source).toBe('#src-res');
    expect(stored.backMatter!.resources!.find((r) => r.uuid === 'src-res')).toMatchObject({
      title: 'A catalog from elsewhere',
      rlinks: [{ href: 'catalogs/elsewhere.json' }],
      documentIds: [{ scheme: RFC, identifier: 'doc-catalog' }],
    });
  });

  it('a source without a back-matter resource gets one; the source points at it', async () => {
    await act(async () => {
      await seed('catalogs/elsewhere.json');
    });
    const user = userEvent.setup();
    renderEditor();
    await openComponent(user);
    await user.click(await screen.findByTestId('ci-source-resolve'));
    const pick = await screen.findByTestId('resolve-ref-pick');
    await waitFor(() => expect(pick).toHaveTextContent('Our catalog'));
    await user.selectOptions(pick, CATALOG);
    await user.click(screen.getByTestId('resolve-ref-pick-apply'));
    expect(await screen.findByTestId('ci-source-resolved')).toHaveTextContent('Our catalog');

    await user.click(screen.getByTestId('save-compdef'));
    await screen.findByTestId('detail-landed');
    const stored = (await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').get(CD))!.artifact;
    const source = stored.components![0]!.controlImplementations![0]!.source;
    expect(source).toMatch(/^#/);
    expect(stored.backMatter!.resources!.find((r) => `#${r.uuid}` === source)).toMatchObject({
      documentIds: [{ scheme: RFC, identifier: 'doc-catalog' }],
      rlinks: [{ href: 'catalogs/elsewhere.json', mediaType: 'application/oscal.catalog+json' }],
    });
  });

  it('a resolving source shows no Resolve… button', async () => {
    await act(async () => {
      await seed('#src-res', 'Our catalog');
    });
    const user = userEvent.setup();
    renderEditor();
    await openComponent(user);
    expect(await screen.findByTestId('ci-source-resolved')).toHaveTextContent('Our catalog');
    expect(screen.queryByTestId('ci-source-resolve')).not.toBeInTheDocument();
  });
});
