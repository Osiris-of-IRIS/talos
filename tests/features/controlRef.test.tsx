/**
 * <ControlRef> and its adoption: wherever a control-id is shown, the label is shown and the id is
 * on hover (todo "Show the control label, not the id"). Decision IDs: ADR-0001, ADR-0016 (amended
 * 2026-12-12), ADR-0021. Covers TEST-CTRL-04.
 *
 * Fixture `tests/data/bsi/kernel-labelled-excerpt.json`: BSI "Stand der Technik Kernel" excerpt (CC-BY-SA-4.0, © BSI),
 * new form — id `_{uuid}`, label `ASST.1.1` / `ASST.1.2`.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalUpload } from '@/data/fileIo';
import { buildCatalogIndex } from '@/data/catalogResolution';
import { ControlRef } from '@/features/shared/ControlRef';
import { SspControlImplementationEditor } from '@/features/ssps/SspControlImplementationEditor';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { ComponentDefinitionAssistantPage } from '@/features/componentDefinitions/ComponentDefinitionAssistantPage';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { SspControlImplementation, SystemSecurityPlan } from '@/models/ssp';
import labelledJson from '../data/bsi/kernel-labelled-excerpt.json';

const NEW_ID = '_b3a2e5a0-380a-4770-86e6-ea1d8d586ad7'; // label ASST.1.1
const OLD_ALT_REF = '_0573247f-65f3-4768-9d27-6c9c0f42c6cd';

function labelledCatalog(): StoredArtifact<Catalog> {
  const { record } = parseOscalUpload<Catalog>(JSON.stringify(labelledJson));
  return {
    uuid: record.uuid,
    type: 'catalog',
    origin: 'imported',
    artifact: record.artifact,
  } as StoredArtifact<Catalog>;
}

const oldFormCatalog: StoredArtifact<Catalog> = {
  uuid: 'aaaaaaaa-0000-4000-8000-0000000000aa',
  type: 'catalog',
  origin: 'imported',
  artifact: {
    uuid: 'aaaaaaaa-0000-4000-8000-0000000000aa',
    metadata: {
      title: 'Old form',
      version: '1',
      oscalVersion: '1.2.3',
      lastModified: '2026-07-01T00:00:00Z',
    },
    controls: [
      {
        id: 'SENS.4.1.2',
        title: 'Passwörter',
        props: [{ name: 'alt-identifier', value: OLD_ALT_REF.slice(1) }],
      },
    ],
  },
} as StoredArtifact<Catalog>;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('<ControlRef>', () => {
  const control: Control = {
    id: NEW_ID,
    title: 'Verfahren',
    props: [{ name: 'label', value: 'ASST.1.1' }],
  };

  it('shows the label with the id on hover, and the id for screen readers', () => {
    render(<ControlRef reference={NEW_ID} control={control} />);
    const ref = screen.getByTestId('control-ref');
    expect(ref).toHaveTextContent(/^ASST\.1\.1/);
    expect(ref).toHaveAttribute('title', `id: ${NEW_ID}`);
    expect(within(ref).getByText(`(id: ${NEW_ID})`)).toHaveClass('sr-only');
    expect(ref).toHaveAttribute('data-resolved', 'true');
  });

  it('names the original reference on hover when it differs from the id (alt-identifier form)', () => {
    const old: Control = { id: 'SENS.4.1.2', title: 'x' };
    render(<ControlRef reference={OLD_ALT_REF} control={old} />);
    const ref = screen.getByTestId('control-ref');
    expect(ref).toHaveTextContent(/^SENS\.4\.1\.2/);
    expect(ref.getAttribute('title')).toBe(`id: SENS.4.1.2 · referenced as: ${OLD_ALT_REF}`);
  });

  it('unresolved: shows the raw id and says it is not resolved', () => {
    render(<ControlRef reference={NEW_ID} />);
    const ref = screen.getByTestId('control-ref');
    expect(ref).toHaveTextContent(new RegExp(`^${NEW_ID}`));
    expect(ref.getAttribute('title')).toBe('not found in the workspace catalogs');
    expect(ref).toHaveAttribute('data-resolved', 'false');
  });

  it('unresolved while catalogs are still loading: no "not found" claim', () => {
    render(<ControlRef reference={NEW_ID} lookedUp={false} />);
    expect(screen.getByTestId('control-ref').getAttribute('title')).toBe(`id: ${NEW_ID}`);
  });

  it('is localized (de)', async () => {
    const { I18nProvider } = await import('@/shared/i18n');
    render(
      <I18nProvider language="de">
        <ControlRef reference={NEW_ID} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('control-ref').getAttribute('title')).toBe(
      'in den Katalogen des Arbeitsbereichs nicht gefunden',
    );
  });
});

describe('SSP editor: requirement summary row', () => {
  function renderEditor(controlIds: string[], catalogs: StoredArtifact<Catalog>[] | null) {
    const value: SspControlImplementation = {
      description: '',
      implementedRequirements: controlIds.map((controlId, i) => ({
        uuid: `ir-${i}`,
        controlId,
        byComponents: [],
      })),
    };
    return render(
      <MemoryRouter>
        <SspControlImplementationEditor
          metadata={{ title: '', version: '1', oscalVersion: '1.2.3', lastModified: '' }}
          onResponsible={() => {}}
          value={value}
          onChange={() => {}}
          systemComponents={[]}
          catalogIndex={catalogs ? buildCatalogIndex(catalogs) : null}
          workspaceComponentDefs={[]}
          applyToScopes={null}
        />
      </MemoryRouter>,
    );
  }

  it('new BSI form: shows the label, not the `_{uuid}` id', () => {
    renderEditor([NEW_ID], [labelledCatalog()]);
    const summary = screen.getByTestId('ir-summary');
    expect(within(summary).getByTestId('control-ref')).toHaveTextContent(/^ASST\.1\.1/);
    expect(within(summary).getByTestId('control-ref')).toHaveAttribute('title', `id: ${NEW_ID}`);
  });

  it('old BSI form referenced by alt-identifier: shows the readable control id', () => {
    renderEditor([OLD_ALT_REF], [oldFormCatalog]);
    expect(within(screen.getByTestId('ir-summary')).getByTestId('control-ref')).toHaveTextContent(
      /^SENS\.4\.1\.2/,
    );
  });

  it('keeps the untitled placeholder for an empty control-id', () => {
    renderEditor([''], [labelledCatalog()]);
    expect(screen.getByTestId('ir-summary')).toHaveTextContent('(no control selected)');
    expect(screen.queryByTestId('control-ref')).toBeNull();
  });
});

describe('SSP detail page', () => {
  const sspUuid = '99999999-8888-4777-8666-555555555556';

  async function seed(controlId: string, withCatalog: boolean) {
    if (withCatalog) {
      const cat = labelledCatalog();
      await ArtifactRepository.forType<Catalog>('catalog').create({ ...cat });
    }
    const ssp: SystemSecurityPlan = {
      uuid: sspUuid,
      metadata: { title: 'SSP', version: '1', oscalVersion: '1.2.3' },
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
      controlImplementation: {
        description: 'impl',
        implementedRequirements: [{ uuid: 'ir-1', controlId }],
      },
    };
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
      uuid: sspUuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: ssp,
    });
  }

  async function renderDetail() {
    render(
      <MemoryRouter initialEntries={[`/ssps/${sspUuid}`]}>
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.setup().click(await screen.findByTestId('tab-control-implementation'));
  }

  it('resolved new-form control: headline shows the label', async () => {
    await seed(NEW_ID, true);
    await renderDetail();
    expect(await screen.findByTestId('control-headline')).toHaveTextContent(
      'ASST.1.1 Verfahren und Regelungen',
    );
  });

  it('unresolved: the raw id, marked as not found', async () => {
    await seed(NEW_ID, false);
    await renderDetail();
    const cell = await screen.findByTestId('ssp-requirement-unresolved');
    expect(within(cell).getByTestId('control-ref')).toHaveAttribute('data-resolved', 'false');
    expect(cell).toHaveTextContent(NEW_ID);
  });
});

describe('Component-definition assistant', () => {
  it('names the control by its label in the set-parameter toggle', async () => {
    const cat = labelledCatalog();
    await ArtifactRepository.forType<Catalog>('catalog').create({ ...cat });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/component-definitions/assistant']}>
        <Routes>
          <Route
            path="/component-definitions/assistant"
            element={<ComponentDefinitionAssistantPage />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByTestId('cdefa-component-title'), 'X');
    await user.type(screen.getByTestId('cdefa-source-picker-input'), 'Kernel');
    await user.click(await screen.findByText(cat.artifact.metadata.title));
    const toggle = await screen.findByTestId('cdefa-set-parameter-toggle');
    expect(toggle).toHaveAttribute('aria-label', 'Set parameters for ASST.1.2');
  });
});

/** Guard: no feature renders a requirement's control-id as raw JSX text; <ControlRef> does that. */
describe('source guard', () => {
  const srcRoot = join(__dirname, '..', '..', 'src');
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return files(full);
      return /\.tsx$/.test(entry) ? [full] : [];
    });
  }

  it('no .tsx renders `{x.controlId}` (or `{x.controlId || …}`) as a JSX child', () => {
    // a JSX child expression is `{` not preceded by `=` (attributes) or `(`/`,` (calls/objects)
    const RAW = /[>}\s]\{\s*[\w?.!]+\.controlId\s*(\}|\|\||\?\?)/;
    const offenders = files(srcRoot)
      .filter((f) => RAW.test(readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')))
      .map((f) => relative(srcRoot, f));
    expect(offenders).toEqual([]);
  });
});
