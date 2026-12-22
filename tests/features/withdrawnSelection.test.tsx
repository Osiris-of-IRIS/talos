/**
 * Withdrawn controls in the selection UI (ADR-0055, amendment 2026-12-22): not offered, counted, and still
 * there to deselect when already chosen. Covers TEST-WITHDRAWN-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { ControlSelectionChecklist } from '@/features/profiles/ControlSelectionChecklist';
import { ComponentDefinitionAssistantPage } from '@/features/componentDefinitions/ComponentDefinitionAssistantPage';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { ToastProvider } from '@/shared/toast';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';

// adr_refs: ["ADR-0055"]

const CAT = 'cccccccc-0000-4000-8000-0000000000bb';
const PROF = 'dddddddd-0000-4000-8000-0000000000bb';
const metadata = { title: 'Withdrawn Catalog', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z' };
const controls: Control[] = [
  { id: 'c1', title: 'Active one' },
  { id: 'c2', title: 'Gone one', props: [{ name: 'status', value: 'withdrawn' }] },
  { id: 'c3', title: 'Active two' },
];

function List({ initial = [], offerWithdrawn }: { initial?: string[]; offerWithdrawn?: boolean }) {
  const [ids, setIds] = useState(new Set(initial));
  return <ControlSelectionChecklist controlsById={new Map(controls.map((c) => [c.id, c]))} selectedIds={ids} onChange={setIds} offerWithdrawn={offerWithdrawn} />;
}

describe('checklist', () => {
  it('does not offer a withdrawn control and says how many it left out', () => {
    render(<List />);
    expect(screen.getAllByTestId('control-checklist-item')).toHaveLength(2);
    expect(screen.getByTestId('control-checklist-withdrawn')).toHaveTextContent('1');
  });

  it('one already selected can be deselected and selected again', async () => {
    const user = userEvent.setup();
    render(<List initial={['c2']} />);
    const box = screen.getByRole('checkbox', { name: /Gone one/ });
    await user.click(box);
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
    expect(screen.queryByTestId('control-checklist-withdrawn')).not.toBeInTheDocument();
  });

  it('offers every control where a list excludes instead of selects', () => {
    render(<List offerWithdrawn />);
    expect(screen.getAllByTestId('control-checklist-item')).toHaveLength(3);
  });
});

describe('pages', () => {
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: CAT, type: 'catalog', origin: 'user', artifact: { uuid: CAT, metadata, controls } });
  });

  it('the component-definition assistant creates no requirement for it and says so', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ComponentDefinitionAssistantPage />
      </MemoryRouter>,
    );
    await user.type(screen.getByTestId('cdefa-source-picker-input'), 'Withdrawn');
    await user.click(await screen.findByTestId('es-result'));
    await waitFor(() => expect(screen.getAllByTestId('cdefa-requirement-row')).toHaveLength(2));
    expect(screen.getByTestId('cdefa-withdrawn-skipped')).toHaveTextContent('1');
  });

  it('adding a profile’s controls to an SSP leaves it out and the question says so', async () => {
    const profile: Profile = { uuid: PROF, metadata: { ...metadata, title: 'All of it' }, imports: [{ href: `#${CAT}`, includeAll: {} }] };
    await ArtifactRepository.forType<Profile>('profile').create({ uuid: PROF, type: 'profile', origin: 'user', artifact: profile });
    const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/ssps/new?tab=import-profile']}>
          <Routes>
            <Route path="/ssps/new" element={<SspEditorPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
    await user.type(await screen.findByTestId('ssp-import-profile-input'), 'All of');
    await user.click(await screen.findByTestId('es-result'));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0]![0]).toMatch(/all 2 controls.*1 withdrawn/is);
    confirm.mockRestore();
  });
});
