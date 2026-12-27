/**
 * Catalog updates in the UI (ADR-0055): the version dialog previews the changes; on the SSP, removed
 * and withdrawn controls are greyed out and labelled the same way, and their content stays editable;
 * the dashboard leaves them out and says so.
 * Covers TEST-UPDATE-03.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalDocument } from '@/models/envelope';
import type { SystemSecurityPlan } from '@/models/ssp';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { IdentityImportDialog } from '@/features/shared/identity/IdentityImportDialog';
import { identityOutcomeToast } from '@/shared/identityMessages';
import { ToastProvider } from '@/shared/toast';
import { en } from '../resolvedTexts';
import v1 from '../data/updates/catalog-v1.json';
import v2 from '../data/updates/catalog-v2.json';
import profileJson from '../data/updates/profile.json';
import sspJson from '../data/updates/ssp.json';

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn(async () => ({ fromCache: false, rows: [] })) }));

const SSP = sspJson['system-security-plan'].uuid;
async function load(doc: unknown) {
  const { type, artifact } = parseOscalDocument(structuredClone(doc));
  return importWithIdentity({ type, artifact, origin: 'imported', source: 'upload' }, async () => 'update');
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  for (const d of [v1, profileJson, sspJson, v2]) await load(d);
});

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('version dialog', () => {
  const doc = { title: 'Update Sample', version: '1.0.0' };
  const prompt = { kind: 'other-version', type: 'catalog', incoming: doc, existing: doc, incomingOlder: false } as const;
  const control = (id: string, label: string, title: string) => ({ id, title, props: [{ name: 'label', value: label }] });

  it('shows counts, the controls by their label and the affected SSPs', async () => {
    render(
      <IdentityImportDialog
        onChoose={() => {}}
        prompt={{
          ...prompt,
          preview: {
            status: 'ready',
            diff: {
              added: [control('_5', 'UPD.2', 'Review suppliers')],
              removed: [control('_2', 'UPD.2', 'Lock the server room')],
              withdrawn: [],
              changed: [{ control: control('_3', 'UPD.3', 'Rotate keys'), aspects: ['title', 'parameters'] }],
            },
            ssps: [{ uuid: 's', title: 'Update Sample System', removed: 1, withdrawn: 1 }],
          },
        }}
      />,
    );
    expect(screen.getByTestId('update-preview-removed')).toHaveTextContent(/1/);
    expect(screen.getByTestId('update-preview-removed')).toHaveTextContent('UPD.2 Lock the server room');
    expect(screen.getByTestId('update-preview-changed')).toHaveTextContent(/UPD\.3 Rotate keys.*title.*parameters/);
    expect(screen.queryByTestId('update-preview-withdrawn')).not.toBeInTheDocument();
    expect(screen.getByTestId('update-preview-ssps')).toHaveTextContent('Update Sample System');
    expect(screen.getByTestId('identity-update')).toHaveFocus();
  });

  it('says so when nothing changed, and when no preview is possible', () => {
    const { rerender } = render(
      <IdentityImportDialog
        onChoose={() => {}}
        prompt={{ ...prompt, preview: { status: 'ready', diff: { added: [], removed: [], withdrawn: [], changed: [] }, ssps: [] } }}
      />,
    );
    expect(screen.getByTestId('update-preview')).toHaveTextContent(en.update_preview_none);
    rerender(<IdentityImportDialog onChoose={() => {}} prompt={{ ...prompt, preview: { status: 'sources-missing' } }} />);
    expect(screen.getByTestId('update-preview')).toHaveTextContent(en.update_preview_sources_missing);
  });

  it('the toast names the number of removed controls', () => {
    const t = vi.fn((key: string) => key);
    const base = { outcome: 'updated', type: 'catalog', tier: null, incoming: doc } as const;
    expect(identityOutcomeToast(t, { ...base, removedControls: 3 })!.text).toBe('identity_toast_updated_removed');
    expect(t).toHaveBeenCalledWith('identity_toast_updated_removed', expect.objectContaining({ count: 3 }));
    expect(identityOutcomeToast(t, { ...base, removedControls: 0 })!.text).toBe('identity_toast_updated');
  });
});

describe('SSP read page', () => {
  it('greys out removed and withdrawn controls the same way and keeps showing their content', async () => {
    renderAt(`/ssps/${SSP}?tab=control-implementation`);
    const rows = await screen.findAllByTestId('ssp-requirement');
    await waitFor(() => expect(rows[1]).toHaveAttribute('data-requirement-state', 'removed'));
    expect(rows.map((r) => r.classList.contains('is-not-required'))).toEqual([false, true, false, true]);
    expect(rows[1]).toHaveTextContent('UPD.2 Lock the server room');
    expect(rows[1]).toHaveTextContent('How UPD.2 is done.');
    expect(within(rows[1]!).getByTestId('requirement-state-badge')).toHaveTextContent(en.requirement_state_removed);
    expect(within(rows[3]!).getAllByTestId('requirement-state-badge')).toHaveLength(1);
    expect(within(rows[3]!).getByTestId('requirement-state-badge')).toHaveTextContent(en.requirement_state_withdrawn);
    expect(within(rows[0]!).queryByTestId('requirement-state-badge')).not.toBeInTheDocument();
  });
});

describe('SSP editor', () => {
  it('marks the removed control, and its text can still be edited and saved', async () => {
    const user = userEvent.setup();
    renderAt(`/ssps/${SSP}/edit?tab=control-implementation`);
    const row = (await screen.findAllByTestId('ir-row'))[1]!;
    await waitFor(() => expect(row).toHaveAttribute('data-requirement-state', 'removed'));
    expect(within(row).getByTestId('ir-summary')).toHaveTextContent('UPD.2');
    await user.click(within(row).getByTestId('ir-summary'));
    expect(within(row).getByTestId('ir-not-required-hint')).toBeInTheDocument();
    const field = within(row).getByTestId('bc-description-textarea');
    expect(field).toBeEnabled();
    await user.clear(field);
    await user.type(field, 'Kept for reference.');
    expect(within(row).getByTestId('bc-status')).toBeEnabled();
    await user.click(screen.getByTestId('save-ssp'));
    await waitFor(async () => {
      const r = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(SSP);
      const ir = r!.artifact.controlImplementation.implementedRequirements[1]!;
      expect(ir.byComponents![0]!.description).toBe('Kept for reference.');
    });
  });

  it('does not call an id the user is still typing "no longer a requirement"', async () => {
    const user = userEvent.setup();
    renderAt(`/ssps/${SSP}/edit?tab=control-implementation`);
    await waitFor(async () => expect((await screen.findAllByTestId('ir-row'))[1]).toHaveAttribute('data-requirement-state', 'removed'));
    await user.click(screen.getByTestId('ci-add-requirement'));
    const row = screen.getAllByTestId('ir-row').at(-1)!;
    await user.type(within(row).getByTestId('ir-control-id-input'), '_b2');
    expect(row).toHaveAttribute('data-requirement-state', 'unknown');
  });
});

describe('dashboard', () => {
  it('says how many requirements it left out', async () => {
    renderAt('/dashboard?tab=implementation');
    await userEvent.click(await screen.findByTestId('dashboard-control-info-toggle'));
    expect(await screen.findByTestId('dashboard-control-not-required')).toHaveTextContent('2');
  });
});
