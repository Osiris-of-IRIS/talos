/**
 * Artifact identity in the UI (ADR-0043): uploading on a list page and adopting from the BSI
 * library leave one entry per document; another version opens the localized dialog (update in
 * place recommended and focused, keep both, cancel); a conflict never offers an update; duplicates
 * and kept versions carry a badge with their versions; TALOS-created artifacts carry a TALOS
 * document-id and re-import as the same document. Toasts are identified by their message (locale
 * key) after awaiting the async compliance check, never by count.
 * Covers TEST-IDENT-03.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { serializeArtifact } from '@/data/fileIo';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalDocument } from '@/models/envelope';
import { TALOS_DOCUMENT_ID_SCHEME } from '@/models/artifactIdentity';
import type { Catalog } from '@/models/catalog';
import type { OscalArtifact } from '@/models/oscalBase';
import { useCatalogsStore } from '@/features/catalogs/store';
import { CatalogsListPage } from '@/features/catalogs/CatalogsListPage';
import { LibraryPage } from '@/features/library/LibraryPage';
import { useLibraryStore } from '@/features/library/store';
import { createBlankProfile } from '@/features/profiles/blank';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { createBlankSsp } from '@/features/ssps/blank';
import { ToastProvider } from '@/shared/toast';
import { en } from '../resolvedTexts';

const DIR = join(__dirname, '../data/identity');
const read = (name: string) => readFileSync(join(DIR, name), 'utf8');

function toastMatcher(key: keyof typeof en): RegExp {
  const parts = en[key].split(/\{\w+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(parts.join('.+?'));
}
function findToast(key: keyof typeof en) {
  const re = toastMatcher(key);
  return screen.queryAllByTestId('toast').find((t) => re.test(t.textContent ?? ''));
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useCatalogsStore.setState({
    items: [],
    loading: false,
    error: null,
    warnings: [],
    selected: new Set(),
  });
  useLibraryStore.setState({
    busyPath: null,
    error: null,
    adoptedTitle: null,
    adoptedRef: null,
    identityResult: null,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderCatalogs() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <CatalogsListPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

const stored = () => ArtifactRepository.forType<Catalog>('catalog').getAll();

/** Upload through the page's file input and wait until the import (and its compliance check) settled. */
async function uploadFile(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.upload(
    screen.getByTestId('catalog-upload-input'),
    new File([read(name)], name, { type: 'application/json' }),
  );
}
async function settle() {
  for (const r of await stored()) {
    await act(async () => {
      await checkRecordCompliance(r);
    });
  }
}

describe('catalog upload (TEST-IDENT-03)', () => {
  it('the same file twice leaves one entry and says it is already loaded', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v1.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1));
    await uploadFile(user, 'alpha-v1.json');
    await waitFor(() => expect(findToast('identity_toast_already_loaded')).toBeDefined());
    expect(findToast('identity_toast_already_loaded')).toHaveTextContent('Identity Alpha');
    expect(findToast('identity_toast_already_loaded')).toHaveAttribute('data-level', 'info');
    expect(screen.getAllByTestId('catalog-item')).toHaveLength(1);
    expect(screen.queryByTestId('identity-dialog')).not.toBeInTheDocument();
    expect(await stored()).toHaveLength(1);
  });

  it('the OSCAL-version warning (ADR-0007) is only raised when something was imported', async () => {
    const old = JSON.parse(read('alpha-v1.json'));
    old.catalog.metadata['oscal-version'] = '1.1.3';
    const text = JSON.stringify(old);
    await act(async () => {
      await useCatalogsStore.getState().importFromText(text);
    });
    expect(useCatalogsStore.getState().warnings.map((w) => w.code)).toEqual([
      'oscal-version-other',
    ]);
    await act(async () => {
      await useCatalogsStore.getState().importFromText(text);
    });
    expect(useCatalogsStore.getState().warnings).toEqual([]);
  });

  it('another version asks; update in place is focused, keeps the entry and its id', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v1.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1));
    await uploadFile(user, 'alpha-v2.json');

    const dialog = await screen.findByTestId('identity-dialog');
    expect(dialog).toHaveAttribute('data-kind', 'other-version');
    expect(
      screen.getByRole('dialog', { name: en.identity_dialog_version_title }),
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId('identity-dialog-existing')).toHaveTextContent('1.0.0');
    expect(within(dialog).getByTestId('identity-dialog-incoming')).toHaveTextContent('2.0.0');
    expect(within(dialog).queryByTestId('identity-dialog-older')).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('identity-update')).toHaveFocus();
    await user.click(within(dialog).getByTestId('identity-update'));

    await waitFor(() => expect(findToast('identity_toast_updated')).toBeDefined());
    await settle();
    expect(screen.queryByTestId('identity-dialog')).not.toBeInTheDocument();
    const all = await stored();
    expect(all).toHaveLength(1);
    expect(all[0]!.uuid).toBe('a1000000-0000-4000-8000-000000000001');
    expect(all[0]!.artifact.metadata.version).toBe('2.0.0');
  });

  it('warns when the new one is older', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v2.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1));
    await uploadFile(user, 'alpha-v1.json');
    expect(await screen.findByTestId('identity-dialog-older')).toHaveTextContent(
      en.identity_dialog_older,
    );
    await user.click(screen.getByTestId('identity-cancel'));
    await waitFor(() => expect(findToast('identity_toast_cancelled')).toBeDefined());
    expect((await stored())[0]!.artifact.metadata.version).toBe('2.0.0');
  });

  it('keep both adds an entry; both carry a badge with their versions', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v1.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1));
    await uploadFile(user, 'alpha-v2.json');
    await user.click(await screen.findByTestId('identity-keep-both'));
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(2));
    await waitFor(() => expect(findToast('identity_toast_kept_both')).toBeDefined());
    await settle();
    const badges = screen.getAllByTestId('identity-badge');
    expect(badges).toHaveLength(2);
    expect(badges.map((b) => b.textContent).join(' ')).toMatch(
      /version 1\.0\.0 — same document as “Identity Alpha” \(version 2\.0\.0\)/,
    );
    expect(badges.map((b) => b.textContent).join(' ')).toMatch(
      /version 2\.0\.0 — same document as “Identity Alpha” \(version 1\.0\.0\)/,
    );
  });

  it('closing the dialog cancels: nothing changes', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v1.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1));
    await uploadFile(user, 'alpha-v2.json');
    await screen.findByTestId('identity-dialog');
    await user.click(screen.getByTestId('modal-close'));
    await waitFor(() => expect(findToast('identity_toast_cancelled')).toBeDefined());
    const all = await stored();
    expect(all).toHaveLength(1);
    expect(all[0]!.artifact.metadata.version).toBe('1.0.0');
  });

  it('a conflict lists the matching documents and offers no update', async () => {
    const user = userEvent.setup();
    renderCatalogs();
    await uploadFile(user, 'alpha-v1.json');
    await uploadFile(user, 'beta-v1.json');
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(2));
    await uploadFile(user, 'conflicting.json');
    const dialog = await screen.findByTestId('identity-dialog');
    expect(dialog).toHaveAttribute('data-kind', 'conflict');
    expect(within(dialog).getByTestId('identity-dialog-matches')).toHaveTextContent(
      'Identity Alpha',
    );
    expect(within(dialog).getByTestId('identity-dialog-matches')).toHaveTextContent(
      'Identity Beta',
    );
    expect(within(dialog).queryByTestId('identity-update')).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('identity-cancel')).toHaveFocus();
    await user.click(within(dialog).getByTestId('identity-cancel'));
    await waitFor(() => expect(findToast('identity_toast_conflict')).toBeDefined());
    expect(findToast('identity_toast_conflict')).toHaveAttribute('data-level', 'warning');
    expect(await stored()).toHaveLength(2);
  });

  it('shows duplicates stored before ADR-0043 with a badge, without merging them', async () => {
    const doc = parseOscalDocument<Catalog>(JSON.parse(read('alpha-v1.json'))).artifact;
    await act(async () => {
      for (const uuid of [
        'f0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000002',
      ]) {
        await ArtifactRepository.forType<Catalog>('catalog').create({
          uuid,
          type: 'catalog',
          origin: 'user',
          artifact: { ...doc, uuid },
        });
      }
    });
    renderCatalogs();
    await waitFor(() => expect(screen.getAllByTestId('identity-badge')).toHaveLength(2));
    expect(await stored()).toHaveLength(2);
  });
});

describe('library adopt (TEST-IDENT-03)', () => {
  it('adopting the same library document twice leaves one catalog and says it is already loaded', async () => {
    const gsDoc = JSON.parse(read('alpha-v1.json'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => gsDoc })),
    );
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter>
          <LibraryPage />
        </MemoryRouter>
      </ToastProvider>,
    );
    const item = screen.getByText('Grundschutz++').closest('li')!;
    const button = within(item).getByRole('button', { name: /Grundschutz\+\+/ });
    await user.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    await settle();
    await user.click(button);
    await waitFor(() => expect(findToast('identity_toast_already_loaded')).toBeDefined());
    const all = await stored();
    expect(all).toHaveLength(1);
    expect(all[0]!.identity?.libraryPath).toBe(
      'control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json',
    );
    // nothing adopted the second time: no version warning for it (the fixture is 1.2.3 anyway)
    expect(useLibraryStore.getState().versionWarnings).toEqual([]);
  });

  it('a second adopt of a 1.1.x library document raises no version warning (nothing imported)', async () => {
    const old = JSON.parse(read('alpha-v1.json'));
    old.catalog.metadata['oscal-version'] = '1.1.3';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => old })),
    );
    const entry = useLibraryStore
      .getState()
      .items.find((e) => e.title === 'Grundschutz++' && e.artifactType === 'catalog')!;
    await act(async () => {
      await useLibraryStore.getState().adopt(entry);
    });
    expect(useLibraryStore.getState().versionWarnings.map((w) => w.code)).toEqual([
      'oscal-version-other',
    ]);
    await act(async () => {
      await useLibraryStore.getState().adopt(entry);
    });
    expect(useLibraryStore.getState().identityResult?.outcome).toBe('already-loaded');
    expect(useLibraryStore.getState().versionWarnings).toEqual([]);
  });
});

describe('TALOS-created artifacts (TEST-IDENT-03)', () => {
  it('every blank factory writes one TALOS document-id, different from the uuid (ADR-0062)', () => {
    for (const a of [createBlankProfile(), createBlankComponentDefinition(), createBlankSsp()]) {
      expect(a.metadata.documentIds).toEqual([
        { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: expect.any(String) },
      ]);
      expect(a.metadata.documentIds![0]!.identifier).not.toBe(a.uuid);
    }
  });

  it('an exported TALOS profile re-imports as the same document (already loaded)', async () => {
    const profile = createBlankProfile();
    profile.metadata.title = 'My Profile';
    profile.imports = [{ href: '#x', includeAll: {} }];
    const rec = await ArtifactRepository.forType('profile').create({
      uuid: profile.uuid,
      type: 'profile',
      origin: 'user',
      artifact: profile,
    });
    const exported = parseOscalDocument<OscalArtifact>(JSON.parse(serializeArtifact(rec)));
    exported.artifact.uuid = '77777777-0000-4000-8000-000000000001'; // another tool may re-issue the uuid
    const r = await importWithIdentity({ ...exported, origin: 'imported', source: 'upload' });
    expect(r.outcome).toBe('already-loaded');
    expect(r.tier).toBe('document-id');
    expect(r.uuid).toBe(profile.uuid);
  });
});
