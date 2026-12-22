/**
 * Language note, language/keywords fields in the metadata editor, and the library keyword filter
 * (todo "Language and keywords", PO 2026-12-12). Decision IDs: ADR-0001, ADR-0012, ADR-0045.
 * Covers TEST-DOCPROPS-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { LanguageNote } from '@/features/shared/LanguageNote';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { LibraryPage } from '@/features/library/LibraryPage';
import { useLibraryStore } from '@/features/library/store';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import { TALOS_NS } from '@/models/talosProps';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { LibraryManifestEntry } from '@/data/libraryLoader';

const BSI_NS = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces';

describe('<LanguageNote>', () => {
  it('shows a note when the document language differs from the UI language', () => {
    render(
      <I18nProvider language="en">
        <LanguageNote language="de" />
      </I18nProvider>,
    );
    expect(screen.getByTestId('language-note')).toHaveTextContent('This document is in German (de); TALOS is set to English.');
  });

  it('is localized (de UI, English document)', () => {
    render(
      <I18nProvider language="de">
        <LanguageNote language="en-GB" />
      </I18nProvider>,
    );
    expect(screen.getByTestId('language-note')).toHaveTextContent('Dieses Dokument ist in Englisch (en-GB); TALOS ist auf Deutsch eingestellt.');
  });

  it('renders nothing for the same primary language or no language', () => {
    const { container } = render(
      <I18nProvider language="de">
        <LanguageNote language="de-DE" />
        <LanguageNote language={undefined} />
      </I18nProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('falls back to the raw tag for an unknown language', () => {
    render(
      <I18nProvider language="en">
        <LanguageNote language="xx" />
      </I18nProvider>,
    );
    expect(screen.getByTestId('language-note')).toHaveTextContent('(xx)');
  });
});

describe('MetadataEditor: language and keywords', () => {
  function Harness() {
    const [a, setA] = useState<ComponentDefinition>({
      uuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      metadata: {
        title: 'CD',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-12T10:00:00Z',
        props: [
          { name: 'language', value: 'de', ns: BSI_NS },
          { name: 'keywords', value: 'ISMS, Cloud', ns: 'https://bsi.bund.de/ns/sdt' },
        ],
      },
    });
    return (
      <>
        <MetadataEditor artifact={a} onChange={setA} />
        <pre data-testid="dump">{JSON.stringify(a.metadata.props ?? [])}</pre>
      </>
    );
  }
  const props = () => JSON.parse(screen.getByTestId('dump').textContent ?? '[]');

  it('shows the values read in any namespace', () => {
    render(<Harness />);
    expect(screen.getByTestId('md-language')).toHaveValue('de');
    expect(screen.getByTestId('md-keywords')).toHaveValue('ISMS, Cloud');
  });

  it('writes the language as one TALOS-namespaced prop', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.clear(screen.getByTestId('md-language'));
    await user.type(screen.getByTestId('md-language'), 'en');
    expect(props().filter((p: { name: string }) => p.name === 'language')).toEqual([
      { name: 'language', value: 'en', ns: TALOS_NS },
    ]);
  });

  it('keeps commas while typing and writes one TALOS-namespaced prop per keyword on blur', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByTestId('md-keywords');
    await user.clear(field);
    await user.type(field, 'Netze, ');
    expect(field).toHaveValue('Netze, ');
    await user.type(field, 'Server');
    await user.tab();
    expect(props().filter((p: { name: string }) => p.name === 'keywords')).toEqual([
      { name: 'keywords', value: 'Netze', ns: TALOS_NS },
      { name: 'keywords', value: 'Server', ns: TALOS_NS },
    ]);
    expect(field).toHaveValue('Netze, Server');
  });
});

describe('Library: keyword filter (any match) and language note', () => {
  const entry = (title: string, extra: Partial<LibraryManifestEntry>): LibraryManifestEntry => ({
    path: `control_layer/${title}/${title}-resolved_catalog.json`,
    artifactType: 'catalog',
    title,
    category: 'Anwenderkatalog',
    sha: 'x',
    size: 1,
    ...extra,
  });

  beforeEach(() => {
    useLibraryStore.setState({
      items: [
        entry('Alpha', { keywords: ['ISMS', 'Cloud'], language: 'de' }),
        entry('Beta', { keywords: ['Netze'] }),
        entry('Gamma', {}),
      ],
      categories: new Set(),
      busyPath: null,
    });
  });

  function renderLibrary() {
    return render(
      <I18nProvider language="en">
        <ToastProvider>
          <MemoryRouter>
            <LibraryPage />
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>,
    );
  }
  const titles = () => screen.getAllByTestId('library-item').map((li) => li.querySelector('strong')?.textContent);

  it('lists every keyword once, sorted, and shows everything while none is picked', async () => {
    renderLibrary();
    await userEvent.click(screen.getByTestId('library-keyword-toggle'));
    const options = within(screen.getByTestId('library-keyword-filter')).getAllByRole('checkbox');
    expect(options.map((o) => o.getAttribute('value'))).toEqual(['Cloud', 'ISMS', 'Netze']);
    expect(screen.getAllByTestId('library-item')).toHaveLength(3);
  });

  it('shows entries matching any picked keyword; clear resets', async () => {
    const user = userEvent.setup();
    renderLibrary();
    await user.click(screen.getByTestId('library-keyword-toggle'));
    const filter = screen.getByTestId('library-keyword-filter');
    await user.click(within(filter).getByLabelText('Netze'));
    expect(titles()).toEqual(['Beta']);
    await user.click(within(filter).getByLabelText('ISMS'));
    expect(titles()).toEqual(['Alpha', 'Beta']);
    await user.click(screen.getByTestId('library-keyword-clear'));
    expect(screen.getAllByTestId('library-item')).toHaveLength(3);
  });

  it('shows the language note on an entry in another language', () => {
    renderLibrary();
    const alpha = screen.getAllByTestId('library-item')[0]!;
    expect(within(alpha).getByTestId('language-note')).toBeInTheDocument();
    expect(within(screen.getAllByTestId('library-item')[1]!).queryByTestId('language-note')).toBeNull();
  });
});

describe('detail page', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });

  it('the SSP detail page shows the note for a German SSP in the English UI', async () => {
    const uuid = '99999999-8888-4777-8666-555555555557';
    const ssp: SystemSecurityPlan = {
      uuid,
      metadata: { title: 'SSP', version: '1', oscalVersion: '1.2.3', props: [{ name: 'language', value: 'de', ns: BSI_NS }] },
      importProfile: { href: '' },
      systemCharacteristics: {
        systemIds: [],
        systemName: 'S',
        description: 'x',
        systemInformation: { informationTypes: [] },
        status: { state: 'operational' },
        authorizationBoundary: { description: '' },
      },
      systemImplementation: { users: [], components: [] },
      controlImplementation: { description: 'impl', implementedRequirements: [] },
    };
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
      uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: ssp,
    });
    render(
      <MemoryRouter initialEntries={[`/ssps/${uuid}`]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('language-note')).toHaveTextContent('German (de)');
  });
});
