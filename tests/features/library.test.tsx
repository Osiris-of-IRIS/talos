/**
 * BSI library browser page. Decision IDs: ADR-0001, ADR-0005, ADR-0010, ADR-0065.
 * Covers TEST-LIB-01 (listing/badge/attribution), TEST-LIB-02 (adopt) and TEST-LIB-06 (new upstream
 * layout: profiles/mapping collections behind the type filter, unsupported kinds are marked,
 * a 404 on adopt shows a localized, actionable error — ADR-0039) and TEST-LIB-11 (search, filters, order: ADR-0065) and TEST-LIB-14 (other publishers: ADR-0112) and TEST-LIB-07 (ADR-0007 version
 * policy on adopt: localized warning for 1.0/1.1 library files, silent for 1.2.x). Toasts are
 * identified by their message (locale key), never by count or order, and the post-adopt compliance
 * check is awaited explicitly (ADR-0040 adds an asynchronous "not compliant" toast).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkRecordCompliance } from '@/data/complianceCheck';
import type { StoredArtifact } from '@/data/db';
import { de, en } from '../resolvedTexts';
import { LibraryPage } from '@/features/library/LibraryPage';
import { DEFAULT_LIBRARY_CATEGORIES, DEFAULT_LIBRARY_PUBLISHERS } from '@/data/libraryManifest';
import { useLibraryStore } from '@/features/library/store';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import catalogDoc from '../data/catalog-minimal.json';
import compDefDoc from '../data/component-definition-minimal.json';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useLibraryStore.setState({
    categories: DEFAULT_LIBRARY_CATEGORIES,
    publishers: DEFAULT_LIBRARY_PUBLISHERS,
    busyPath: null,
    warning: null,
    error: null,
    adoptedTitle: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A matcher for a toast rendered from locale `key` (params become wildcards) — identifies a toast
 * by what it says, not by how many toasts there are or in which order they arrive. */
function toastMatcher(catalog: Record<string, string>, key: string): RegExp {
  const template = catalog[key];
  if (!template) throw new Error(`missing locale key ${key}`);
  const parts = template.split(/\{\w+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(parts.join('.+?'));
}

/** Every ADR-0007 import *version* warning (src/shared/importMessages.ts WARNING_KEYS). */
const VERSION_WARNING_KEYS = ['import_warning_oscal_version_missing', 'import_warning_oscal_version_other'];

function toastTexts(): string[] {
  return screen.queryAllByTestId('toast').map((t) => t.textContent ?? '');
}

/**
 * Wait until the adopt flow is complete: the record is stored and its post-adopt compliance check
 * (which may add a "not compliant" toast, ADR-0040) has settled. The check is memoized per stored
 * revision, so this awaits the very promise the page awaits; then React flushes its toast.
 */
async function adoptSettled(type: 'componentDefinition' | 'catalog'): Promise<void> {
  let record: StoredArtifact | undefined;
  await waitFor(async () => {
    record = (await ArtifactRepository.forType(type).getAll())[0];
    expect(record).toBeDefined();
  });
  await act(async () => {
    await checkRecordCompliance(record!);
  });
}

/** Opens a filter's dropdown and returns it (ADR-0065 §1). */
async function openFilter(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByTestId(`library-${name}-toggle`));
  return within(screen.getByTestId(`library-${name}-filter`));
}

describe('listing + attribution (TEST-LIB-01)', () => {
  it('shows Anwenderkataloge, Komponenten and Mappings by default and hides Quellkataloge', () => {
    render(
      <ToastProvider>
        <MemoryRouter>
          <LibraryPage />
        </MemoryRouter>
      </ToastProvider>,
    );
    expect(screen.getByText('Grundschutz++')).toBeInTheDocument(); // Anwenderkatalog
    expect(screen.getByText('Passwortrichtlinie')).toBeInTheDocument(); // Komponente
    const mappings = screen.getAllByTestId('library-item').filter((li) => li.dataset.artifactType === 'mapping-collection');
    expect(mappings).toHaveLength(2);
    expect(screen.queryByText('BSI Stand der Technik Kernel')).not.toBeInTheDocument(); // Quellkatalog, hidden
    expect(screen.queryByTestId('library-badge')).not.toBeInTheDocument(); // everything is read-only (ADR-0065 §5)
    expect(screen.getByTestId('library-attribution')).toHaveTextContent('CC-BY-SA-4.0');
  });

  it('reveals Quellkataloge with the type filter', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter>
          <LibraryPage />
        </MemoryRouter>
      </ToastProvider>,
    );
    await user.click((await openFilter(user, 'type')).getByRole('checkbox', { name: 'Source catalogs' }));
    expect(screen.getByText('BSI Stand der Technik Kernel')).toBeInTheDocument();
  });
});

describe('other publishers (TEST-LIB-14)', () => {
  const titles = () => screen.queryAllByTestId('library-item').map((li) => li.querySelector('strong')?.textContent);

  it('BSI only at first, with its license; NIST on request, with its own and a hint at its profiles', async () => {
    const user = userEvent.setup();
    renderLibrary();
    expect(titles().some((x) => /NIST|ISM/.test(x!))).toBe(false);
    expect(screen.getByTestId('library-attribution')).not.toHaveTextContent('CC0-1.0');
    const publisher = await openFilter(user, 'publisher');
    await user.click(publisher.getByRole('checkbox', { name: 'BSI' }));
    await user.click(publisher.getByRole('checkbox', { name: 'NIST (USA)' }));
    expect(titles()).toHaveLength(6);
    expect(titles()).toContain('NIST Cybersecurity Framework 2.0');
    expect(screen.getAllByTestId('library-publisher')).toHaveLength(6);
    expect(screen.getByTestId('library-attribution')).toHaveTextContent('CC0-1.0');
    expect(screen.getByTestId('library-attribution')).not.toHaveTextContent('CC-BY-SA-4.0');
    await user.click(within(screen.getByTestId('library-other-types')).getByRole('button'));
    expect(titles()).toHaveLength(10);
  });

  it('a search says what other publishers have', async () => {
    const user = userEvent.setup();
    renderLibrary();
    await user.type(screen.getByTestId('library-search'), 'Information security manual');
    expect(titles()).toEqual([]);
    expect(screen.getByTestId('library-other-publishers')).toHaveTextContent('6');
    await user.click(within(screen.getByTestId('library-other-publishers')).getByRole('button'));
    expect(titles()).toContain('Information security manual (ISM)');
    expect(screen.getByTestId('library-attribution')).toHaveTextContent('CC-BY-4.0');
  });
});

describe('search, filters, order (TEST-LIB-11)', () => {
  const titles = () => screen.queryAllByTestId('library-item').map((li) => li.querySelector('strong')?.textContent);

  it('starts with the Grundschutz++ catalog; colours follow the document type', async () => {
    const user = userEvent.setup();
    renderLibrary();
    expect(titles()[0]).toBe('Grundschutz++');
    await openFilter(user, 'type');
    await user.click(screen.getByTestId('library-type-clear'));
    expect(titles().slice(0, 2)).toEqual(['Grundschutz++', 'BSI Stand der Technik Kernel']);
    const kernel = screen.getAllByTestId('library-item')[1]!;
    expect(kernel).toHaveAttribute('data-artifact-type', 'catalog');
    expect(kernel).toHaveTextContent(/used by \d+ library documents/);
  });

  it('finds remarks and shows the passage; says how many matches the type filter hides', async () => {
    const user = userEvent.setup();
    renderLibrary();
    await user.type(screen.getByTestId('library-search'), 'Katalogautoren');
    expect(await screen.findByTestId('library-other-types')).toBeInTheDocument(); // the Kernel, a source catalog
    await user.click(within(screen.getByTestId('library-other-types')).getByRole('button'));
    expect(titles()).toEqual(['BSI Stand der Technik Kernel']);
    expect(screen.getByTestId('library-excerpt')).toHaveTextContent('Katalogautoren');
    await user.clear(screen.getByTestId('library-search'));
    await user.type(screen.getByTestId('library-search'), 'Supply Chain Security');
    expect(titles()[0]).toBe('Lieferkettensicherheit');
    expect(screen.getAllByTestId('library-official-title')[0]).toHaveTextContent('Supply Chain Security');
    await user.type(screen.getByTestId('library-search'), ' zzz');
    expect(screen.getByTestId('library-empty')).toBeInTheDocument();
  });

  it('each filter is a dropdown: closed at first, one open at a time, says how many values are selected', async () => {
    const user = userEvent.setup();
    renderLibrary();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const type = screen.getByTestId('library-type-toggle');
    expect(type).toHaveTextContent('Type (3)');
    expect(type).toHaveAttribute('aria-expanded', 'false');
    await user.click((await openFilter(user, 'type')).getByRole('checkbox', { name: 'Profiles' }));
    expect(type).toHaveAttribute('aria-expanded', 'true'); // stays open to select several
    expect(type).toHaveTextContent('Type (4)');
    await openFilter(user, 'norm');
    expect(type).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('library-norm-toggle')).toHaveFocus();
    await openFilter(user, 'type');
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('filters by target group and norm', async () => {
    const user = userEvent.setup();
    renderLibrary();
    await user.click((await openFilter(user, 'target-group')).getByLabelText('Bundesbehörden'));
    expect(titles().sort()).toEqual(['DIVA', 'Entwurf Mindeststandard TLS']);
    await user.click((await openFilter(user, 'norm')).getByLabelText('§ 44 Abs. 1 BSIG'));
    expect(titles()).toEqual(['Entwurf Mindeststandard TLS']);
    await openFilter(user, 'target-group');
    await user.click(screen.getByTestId('library-target-group-clear'));
    expect(titles()).toHaveLength(4);
  });
});

describe('adopt (TEST-LIB-02)', () => {
  it('fetches and copies a library component-definition into the workspace', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => (String(url).includes('component_definition') ? compDefDoc : catalogDoc),
      })),
    );
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter>
          <LibraryPage />
        </MemoryRouter>
      </ToastProvider>,
    );

    const item = screen.getByText('Passwortrichtlinie').closest('li')!;
    await user.click(within(item).getByRole('button', { name: /Adopt Passwortrichtlinie/ }));

    await adoptSettled('componentDefinition');
    const adoptedMsg = toastMatcher(en, 'library_adopted_status');
    const toast = screen.getAllByTestId('toast').find((t) => adoptedMsg.test(t.textContent ?? ''));
    expect(toast).toHaveAttribute('data-level', 'success');
    expect(toast).toHaveTextContent('Passwortrichtlinie');
    const adopted = await ArtifactRepository.forType('componentDefinition').getAll();
    expect(adopted).toHaveLength(1);
    expect(adopted[0]!.origin).toBe('user');
  });
});

function renderLibrary() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <LibraryPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('new upstream layout (TEST-LIB-06)', () => {
  it('hides profiles by default, reveals them with the type filter', async () => {
    const user = userEvent.setup();
    renderLibrary();
    const listText = () => screen.getByTestId('library-list').textContent ?? '';
    expect(listText()).not.toMatch(/\[profile\]/);
    expect(listText()).toMatch(/\[mapping-collection\]/); // since ADR-0065's amendment of 2026-12-26
    expect(screen.getByText('Keycloak')).toBeInTheDocument(); // new upstream component
    await openFilter(user, 'type');
    await user.click(screen.getByTestId('library-type-clear'));
    expect(listText()).toMatch(/\[profile\]/);
  });

  it('offers mapping collections (ADR-0071); a kind TALOS has no page for is marked, with a disabled button', async () => {
    const mapping = useLibraryStore.getState().items.find((e) => e.artifactType === 'mapping-collection')!;
    const unknown = { ...mapping, path: 'x/new-kind.json', artifactType: 'new-kind' };
    useLibraryStore.setState({ items: [mapping, unknown], categories: new Set() });
    renderLibrary();
    const [known, other] = screen.getAllByTestId('library-item') as [HTMLElement, HTMLElement];
    expect(within(known).getByRole('button')).toBeEnabled();
    expect(within(known).queryByTestId('library-unsupported')).not.toBeInTheDocument();
    expect(within(other).getByTestId('library-unsupported')).toHaveTextContent(/not supported/i);
    expect(within(other).getByRole('button')).toBeDisabled();
    useLibraryStore.setState(useLibraryStore.getInitialState());
  });

  it('shows a localized, actionable error toast when the adopted file 404s upstream', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' })),
    );
    const user = userEvent.setup();
    renderLibrary();
    const item = screen.getByText('Keycloak').closest('li')!;
    await user.click(within(item).getByRole('button', { name: /Adopt Keycloak/ }));
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveAttribute('data-level', 'error');
    expect(toast).toHaveTextContent('Keycloak');
    expect(toast).toHaveTextContent(/HTTP 404/);
    expect(toast).toHaveTextContent(/reorganised/i);
    expect(await ArtifactRepository.forType('componentDefinition').getAll()).toHaveLength(0);
  });
});

describe('ADR-0007 version policy on adopt (TEST-LIB-07)', () => {
  function stubFetchWithVersion(version: string) {
    const doc = structuredClone(compDefDoc) as unknown as { 'component-definition': { metadata: Record<string, unknown> } };
    doc['component-definition'].metadata['oscal-version'] = version;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => doc })),
    );
  }

  function renderLibraryDe() {
    return render(
      <I18nProvider language="de">
        <ToastProvider>
          <MemoryRouter>
            <LibraryPage />
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>,
    );
  }

  it('shows a localized version warning when adopting a 1.1.x library file, and still adopts it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetchWithVersion('1.1.2');
    const user = userEvent.setup();
    renderLibraryDe();
    const item = screen.getByText('Passwortrichtlinie').closest('li')!;
    await user.click(within(item).getByRole('button', { name: /Passwortrichtlinie/ }));
    await adoptSettled('componentDefinition');
    const version = toastMatcher(de, 'import_warning_oscal_version_other');
    const warning = screen.getAllByTestId('toast').find((t) => version.test(t.textContent ?? ''));
    expect(warning).toBeDefined();
    expect(warning).toHaveAttribute('data-level', 'warning');
    expect(warning).toHaveTextContent('Als OSCAL 1.1.2 importiert. Beim Export schreibt TALOS OSCAL 1.2.3.');
    expect(toastTexts().some((x) => toastMatcher(de, 'library_adopted_status').test(x))).toBe(true);
    expect(await ArtifactRepository.forType('componentDefinition').getAll()).toHaveLength(1);
  });

  it('adopts a 1.2.2 library file without a version warning', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    stubFetchWithVersion('1.2.2');
    const user = userEvent.setup();
    renderLibraryDe();
    const item = screen.getByText('Passwortrichtlinie').closest('li')!;
    await user.click(within(item).getByRole('button', { name: /Passwortrichtlinie/ }));
    await adoptSettled('componentDefinition');
    const texts = toastTexts();
    expect(texts.some((x) => toastMatcher(de, 'library_adopted_status').test(x))).toBe(true);
    // What this test is about: no ADR-0007 version warning. Other toasts (e.g. the ADR-0040
    // compliance warning for a fixture without a creator) are not its concern.
    for (const key of VERSION_WARNING_KEYS) {
      expect(texts.filter((x) => toastMatcher(de, key).test(x))).toEqual([]);
    }
  });
});
