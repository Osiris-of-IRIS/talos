/**
 * The component-definitions an SSP uses, on its read page and in the editor (ADR-0063 §2): open until
 * the workspace has them, with a one-click import from the BSI library, else "Resolve…".
 * Decision IDs: ADR-0001, ADR-0063, ADR-0054, ADR-0012. Covers TEST-CDSRC-02.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalUpload } from '@/data/fileIo';
import { I18nProvider } from '@/shared/i18n';
import { ToastProvider } from '@/shared/toast';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { createBlankSsp } from '@/features/ssps/blank';
import { importComponentFromDefinition, withComponentFromDefinition } from '@/features/ssps/componentImport';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { SystemSecurityPlan } from '@/models/ssp';

const text = readFileSync(join(__dirname, '../data/bsi/passwortrichtlinie-component_definition.json'), 'utf-8');
const cd = parseOscalUpload<ComponentDefinition>(text).record;
const component = cd.artifact.components!.find((c) => c.title === 'Passwortrichtlinie')!;
const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const cdRepo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');

async function store(ssp: SystemSecurityPlan): Promise<StoredArtifact<SystemSecurityPlan>> {
  ssp.metadata.title = 'Mitarbeitende';
  return sspRepo().create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
}
const open = (path: string) =>
  render(
    <I18nProvider language="en">
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/ssps/:uuid" element={<SspDetailPage />} />
            <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
async function implementationTab() {
  await userEvent.click(await screen.findByRole('tab', { name: /System implementation/i }));
  return screen.findByTestId('ssp-cd-references');
}
const online = () =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    decodeURIComponent(String(url)).includes('Passwortrichtlinie-component_definition.json')
      ? new Response(text, { status: 200 })
      : new Response('', { status: 404 }),
  ));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['read page', (u: string) => `/ssps/${u}`],
  ['editor', (u: string) => `/ssps/${u}/edit`],
])('%s', (_name, path) => {
  it('shows the open reference and imports the definition from the BSI library in one click', async () => {
    online();
    const ssp = await store(withComponentFromDefinition(createBlankSsp(), cd, component));
    open(path(ssp.uuid));
    const section = await implementationTab();
    expect(await within(section).findByTestId('ssp-cd-reference-open')).toHaveTextContent(cd.artifact.metadata.title);
    expect(section).toHaveTextContent('Passwortrichtlinie');

    await userEvent.click(within(section).getByTestId('ssp-cd-reference-import'));
    const resolved = await within(section).findByTestId('ssp-cd-reference-resolved');
    const [adopted] = await cdRepo().getAll();
    expect(within(resolved).getByRole('link')).toHaveAttribute('href', `/component-definitions/${adopted!.uuid}`);
    expect(within(section).queryByTestId('ssp-cd-reference-import')).toBeNull();
    // Resolved by document-id: the SSP itself is not touched.
    expect((await sspRepo().get(ssp.uuid))!.updatedAt).toBe(ssp.updatedAt);
  });
});

describe('read page', () => {
  it('stays open, with the reason shown, when the library cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    const ssp = await store(withComponentFromDefinition(createBlankSsp(), cd, component));
    open(`/ssps/${ssp.uuid}`);
    const section = await implementationTab();
    await userEvent.click(await within(section).findByTestId('ssp-cd-reference-import'));
    expect(await screen.findByTestId('toast')).toBeInTheDocument();
    expect(within(section).getByTestId('ssp-cd-reference-open')).toBeInTheDocument();
    expect(await cdRepo().count()).toBe(0);
  });

  it('offers "Resolve…" for a definition nobody knows, and remembers the choice in the SSP', async () => {
    const ssp = createBlankSsp();
    ssp.systemImplementation.components.push(importComponentFromDefinition('77777777-7777-4777-8777-777777777777', component));
    const record = await store(ssp);
    await cdRepo().create({ uuid: cd.uuid, type: 'componentDefinition', origin: 'imported', artifact: cd.artifact });
    open(`/ssps/${record.uuid}`);
    const section = await implementationTab();
    await userEvent.click(await within(section).findByTestId('ssp-cd-reference-resolve'));
    await userEvent.click(await screen.findByTestId(`resolve-ref-pick-${cd.uuid}`));
    await waitFor(() => expect(screen.getByTestId('ssp-cd-reference-resolved')).toBeInTheDocument());
    const saved = (await sspRepo().get(record.uuid))!.artifact.systemImplementation.components.at(-1)!;
    expect(saved.links?.[0]?.rel).toBe('imported-from');
  });

  it('shows nothing for an SSP without imported components', async () => {
    const ssp = await store(createBlankSsp());
    open(`/ssps/${ssp.uuid}`);
    await userEvent.click(await screen.findByRole('tab', { name: /System implementation/i }));
    expect(screen.queryByTestId('ssp-cd-references')).toBeNull();
  });
});
