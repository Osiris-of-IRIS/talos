/**
 * Parameters are named by their label with the id on hover; compliance messages name a requirement by
 * its control's label from the workspace catalogs (ADR-0016, amended 2026-12-19 (2)); on a
 * component-definition, removed controls are greyed out like on an SSP and stay editable (ADR-0055 §3).
 * Covers TEST-CTRL-07, TEST-UPDATE-06.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { importWithIdentity } from '@/data/identityImport';
import { loadControlNames } from '@/data/controlNames';
import { parseOscalDocument } from '@/models/envelope';
import { getParamName } from '@/models/readableId';
import type { ComplianceIssue } from '@/models/compliance';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { ComponentDefinitionEditorPage } from '@/features/componentDefinitions/ComponentDefinitionEditorPage';
import { ByComponentParams } from '@/features/ssps/ByComponentParams';
import { ParamRef } from '@/features/shared/ParamRef';
import { ComplianceIssueList } from '@/features/shared/compliance/ComplianceIssueList';
import { formatIssue } from '@/shared/complianceMessages';
import { ToastProvider } from '@/shared/toast';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { en } from '../resolvedTexts';
import v1 from '../data/updates/catalog-v1.json';
import v2 from '../data/updates/catalog-v2.json';

const id = (n: number) => `_b200000${n}-0000-4000-8000-00000000000${n}`;
const PARAM = '_b3000003-0000-4000-8000-000000000003';
async function load(doc: unknown) {
  const { type, artifact } = parseOscalDocument(structuredClone(doc));
  return importWithIdentity({ type, artifact, origin: 'imported', source: 'upload' }, async () => 'update');
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('parameters', () => {
  it('getParamName: label, else id', () => {
    expect(getParamName({ id: PARAM, label: 'a period' })).toBe('a period');
    expect(getParamName({ id: PARAM, label: ' ' })).toBe(PARAM);
    expect(getParamName({ id: PARAM })).toBe(PARAM);
  });

  it('<ParamRef> shows the label; the id is on hover and for screen readers', () => {
    const { rerender } = render(<ParamRef id={PARAM} param={{ id: PARAM, label: 'a period' }} />);
    const ref = screen.getByTestId('param-ref');
    expect(ref).toHaveTextContent(/^a period/);
    expect(ref).toHaveAttribute('title', `id: ${PARAM}`);
    expect(within(ref).getByText(`(id: ${PARAM})`)).toHaveClass('sr-only');
    rerender(<ParamRef id={PARAM} />);
    expect(screen.getByTestId('param-ref').textContent).toBe(PARAM);
  });

  it('SSP parameter fields are announced by label', () => {
    render(
      <ByComponentParams
        control={{ id: id(3), title: 'Rotate keys', params: [{ id: PARAM, label: 'a period' }] }}
        value={undefined}
        onChange={() => {}}
      />,
    );
    expect(screen.getByTestId('bc-param-text')).toHaveAccessibleName('Value of parameter a period for this component');
    expect(screen.getByTestId('param-ref')).toHaveAttribute('title', `id: ${PARAM}`);
  });
});

describe('compliance messages', () => {
  const issue: ComplianceIssue = {
    pointer: '/system-security-plan/control-implementation/implemented-requirements/2/uuid',
    path: [{ key: 'control-implementation' }, { key: 'implemented-requirements' }, { index: 2, hint: id(3) }, { key: 'uuid' }],
    code: 'required',
    params: {},
  };

  it('name the requirement by the label from the catalog, also one that was removed', async () => {
    await load(v1);
    await load(v2);
    const t = (key: string) => key;
    const removed = { ...issue, path: [...issue.path.slice(0, 2), { index: 1, hint: id(2) }] };
    const nameOf = await loadControlNames([issue, removed]);
    expect(formatIssue(t, issue, nameOf)).toContain('#3 (UPD.3)');
    expect(formatIssue(t, removed, nameOf)).toContain('#2 (UPD.2)');
    expect(nameOf('unknown')).toBe('unknown');
  });

  it('the issue list looks the label up', async () => {
    await load(v1);
    render(<ComplianceIssueList issues={[issue]} />);
    await waitFor(() => expect(screen.getByTestId('compliance-issue')).toHaveTextContent('#3 (UPD.3)'));
  });
});

describe('component-definitions', () => {
  const CD = 'f4000000-0000-4000-8000-000000000001';
  async function seed() {
    await load(v1);
    const catalog = (await ArtifactRepository.forType('catalog').getAll())[0]!;
    const artifact: ComponentDefinition = {
      ...createBlankComponentDefinition(),
      uuid: CD,
      components: [{
        uuid: 'f4000000-0000-4000-8000-0000000000c1', type: 'software', title: 'Tool', description: 'x',
        controlImplementations: [{
          uuid: 'f4000000-0000-4000-8000-0000000000c2', source: `#${catalog.uuid}`, description: 'y',
          implementedRequirements: [2, 3, 4].map((n) => ({
            uuid: `f400000${n}-0000-4000-8000-0000000000e1`, controlId: id(n), description: `Does ${n}.`,
            ...(n === 3 ? { setParameters: [{ paramId: PARAM, values: ['daily'] }] } : {}),
          })),
        }],
      }],
    };
    artifact.metadata.title = 'Tool';
    await ArtifactRepository.forType('componentDefinition').create({ uuid: CD, type: 'componentDefinition', origin: 'user', artifact });
    await load(v2);
  }
  function renderAt(path: string) {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
            <Route path="/component-definitions/:uuid/edit" element={<ComponentDefinitionEditorPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
  }

  it('read page: removed and withdrawn rows are greyed and labelled; a parameter shows its label', async () => {
    const user = userEvent.setup();
    await seed();
    renderAt(`/component-definitions/${CD}?tab=components`);
    await user.click(await screen.findByTestId('compdef-component-summary'));
    const rows = await screen.findAllByTestId('compdef-requirement');
    await waitFor(() => expect(rows.map((r) => r.dataset.requirementState)).toEqual(['removed', 'required', 'withdrawn']));
    expect(rows.map((r) => r.classList.contains('is-not-required'))).toEqual([true, false, true]);
    expect(rows[0]).toHaveTextContent('UPD.2 Lock the server room');
    expect(within(rows[0]!).getByTestId('requirement-state-badge')).toHaveTextContent(en.requirement_state_removed);
    expect(within(rows[0]!).queryByRole('link')).toBeNull();
    expect(within(rows[1]!).getByTestId('compdef-set-parameters')).toHaveTextContent(/within a set period.*daily/);
  });

  it('editor: the removed control is marked and its text stays editable', async () => {
    const user = userEvent.setup();
    await seed();
    renderAt(`/component-definitions/${CD}/edit?tab=components`);
    const summary = await screen.findByTestId('compdef-component-summary');
    if (!screen.queryAllByTestId('implemented-requirement').length) await user.click(summary);
    const row = (await screen.findAllByTestId('implemented-requirement'))[0]!;
    await waitFor(() => expect(row).toHaveAttribute('data-requirement-state', 'removed'));
    expect(row).toHaveTextContent('UPD.2 Lock the server room');
    const field = within(row).getByTestId('ir-description-textarea');
    await user.clear(field);
    await user.type(field, 'Kept.');
    expect(field).toHaveValue('Kept.');
  });
});
