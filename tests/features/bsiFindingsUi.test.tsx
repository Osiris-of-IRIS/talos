/**
 * BSI rule findings in the UI (ADR-0061): the same searchable, filterable list of coloured cards opens
 * after an import with findings and is a tab on the detail page. BSI's messages are shown untranslated.
 * Decision IDs: ADR-0061, ADR-0012, ADR-0001. Covers TEST-BSIRULES-03.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { _resetDbForTests } from '@/data/db';
import { _resetBsiRulesForTests } from '@/data/bsiRules';
import { ComponentDefinitionsListPage } from '@/features/componentDefinitions/ComponentDefinitionsListPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { useComponentDefinitionsStore } from '@/features/componentDefinitions/store';
import { BsiFindingsProvider } from '@/features/shared/bsiRules/BsiFindingsProvider';
import { FindingsPanel } from '@/features/shared/bsiRules/FindingsPanel';
import type { BsiCheck, BsiFinding } from '@/models/bsiFindings';
import { I18nProvider } from '@/shared/i18n';
import { ToastProvider } from '@/shared/toast';
import { de } from '../resolvedTexts';

const text = readFileSync(join(__dirname, '../data/bsi-rules/component-definition-findings.json'), 'utf8');
const plain = readFileSync(join(__dirname, '../data/component-definition-minimal.json'), 'utf8');
const cards = () => screen.queryAllByTestId('finding-card');

const finding = (n: number, over: Partial<BsiFinding> = {}): BsiFinding => ({
  pointer: `/catalog/metadata/props/${n}/name`,
  path: [{ key: 'metadata' }, { key: 'props' }, { index: n }],
  kind: 'property',
  message: `Message ${n}`,
  ...over,
});
const check = (findings: BsiFinding[], over: Partial<BsiCheck> = {}): BsiCheck => ({
  checkedAt: '2026-12-21T10:00:00Z',
  overlayVersion: '1.5.0',
  overlaySource: 'live',
  findings,
  ...over,
});

function app(path: string) {
  return render(
    <ToastProvider>
      <BsiFindingsProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/component-definitions" element={<ComponentDefinitionsListPage />} />
            <Route path="/component-definitions/:uuid" element={<ComponentDefinitionDetailPage />} />
          </Routes>
        </MemoryRouter>
      </BsiFindingsProvider>
    </ToastProvider>,
  );
}
const upload = (content: string) =>
  userEvent.upload(screen.getByTestId('compdef-upload-input'), new File([content], 'x.json', { type: 'application/json' }));

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  // Badges and BSI findings are for OSCAL experts (ADR-0066).
  _resetUserSettingsForTests();
  await updateUserSettings({ expert: { showOscalDetails: true } });
  _resetBsiRulesForTests();
  useComponentDefinitionsStore.setState({ items: [], warnings: [], error: null, selected: new Set() });
});

describe('findings panel', () => {
  const findings = [
    finding(0),
    finding(1, { kind: 'namespace', message: 'Wrong namespace', value: 'https://example.org/ns' }),
    finding(2, { kind: 'missing', message: 'Every component needs one', path: [{ key: 'components' }, { index: 0, hint: 'Keycloak' }], pointer: '/x/components/0' }),
  ];

  it('one coloured card per finding: kind, place, BSI’s message marked as English, value', () => {
    render(<FindingsPanel check={check(findings)} />);
    expect(cards()).toHaveLength(3);
    const card = cards()[1]!;
    expect(card).toHaveAttribute('data-kind', 'namespace');
    expect(card).toHaveTextContent('Namespace');
    expect(within(card).getByText('Wrong namespace')).toHaveAttribute('lang', 'en');
    expect(card).toHaveTextContent('https://example.org/ns');
    expect(cards()[2]).toHaveTextContent('Keycloak');
    expect(screen.getByTestId('findings-meta')).toHaveTextContent('1.5.0');
  });

  it('search looks at message, value and place; filters combine with it; reset shows all again', async () => {
    const user = userEvent.setup();
    render(<FindingsPanel check={check(findings)} />);
    const search = screen.getByTestId('findings-search');
    await user.type(search, 'keyCLOAK');
    expect(cards()).toHaveLength(1);
    await user.clear(search);
    await user.type(search, 'example.org');
    expect(cards()).toHaveLength(1);
    await user.click(screen.getByTestId('findings-kind-missing'));
    expect(cards()).toHaveLength(0);
    expect(screen.getByTestId('findings-no-match')).toBeInTheDocument();
    await user.click(screen.getByTestId('findings-reset'));
    expect(cards()).toHaveLength(3);
    await user.selectOptions(screen.getByTestId('findings-section'), 'components');
    expect(cards()).toHaveLength(1);
  });

  it('kinds can be combined and show how many there are; kinds without findings are not offered', async () => {
    const user = userEvent.setup();
    render(<FindingsPanel check={check(findings)} />);
    expect(screen.queryByTestId('findings-kind-format')).not.toBeInTheDocument();
    const missing = screen.getByTestId('findings-kind-missing');
    expect(missing).toHaveTextContent('(1)');
    await user.click(missing);
    expect(missing).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByTestId('findings-kind-namespace'));
    expect(cards()).toHaveLength(2);
    expect(screen.getByTestId('findings-count')).toHaveTextContent('2');
  });

  it('long lists render in steps', async () => {
    render(<FindingsPanel check={check(Array.from({ length: 120 }, (_, i) => finding(i)))} />);
    expect(cards()).toHaveLength(50);
    await userEvent.click(screen.getByTestId('findings-more'));
    expect(cards()).toHaveLength(100);
  });

  it('says when nothing was found, and when the bundled rules were used', () => {
    render(<FindingsPanel check={check([], { overlaySource: 'bundled' })} />);
    expect(screen.getByTestId('findings-none')).toBeInTheDocument();
    expect(screen.queryByTestId('findings-search')).not.toBeInTheDocument();
    expect(screen.getByTestId('findings-meta')).toHaveTextContent('bundled');
  });
});

describe('import and detail page', () => {
  it('an import with findings opens the list; the detail page keeps it as a tab', async () => {
    const page = app('/component-definitions');
    await upload(text);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByTestId('finding-card')).toHaveLength(9);
    await userEvent.click(within(dialog).getByTestId('modal-close'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const [record] = await ArtifactRepository.forType('componentDefinition').getAll();
    page.unmount();
    app(`/component-definitions/${record!.uuid}`);
    const tab = await screen.findByTestId('tab-bsi-rules');
    expect(tab).toHaveTextContent('(9)');
    await userEvent.click(tab);
    expect(cards()).toHaveLength(9);
  });

  it('the dialog survives leaving the page the import started on', async () => {
    const outer = (page: boolean) => (
      <ToastProvider>
        <BsiFindingsProvider>
          <MemoryRouter>{page ? <ComponentDefinitionsListPage /> : <p>elsewhere</p>}</MemoryRouter>
        </BsiFindingsProvider>
      </ToastProvider>
    );
    const view = render(outer(true));
    await upload(text);
    await waitFor(async () => expect(await ArtifactRepository.forType('componentDefinition').count()).toBe(1));
    view.rerender(outer(false));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('a file without BSI properties: no dialog, no tab', async () => {
    const page = app('/component-definitions');
    await upload(plain);
    await waitFor(async () => expect(await ArtifactRepository.forType('componentDefinition').count()).toBe(1));
    const [record] = await ArtifactRepository.forType('componentDefinition').getAll();
    page.unmount();
    app(`/component-definitions/${record!.uuid}`);
    await screen.findByTestId('tab-metadata');
    expect(screen.queryByTestId('tab-bsi-rules')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('German UI: labels are German, BSI’s message stays as BSI wrote it (PO 2026-12-21)', () => {
    render(
      <I18nProvider language="de">
        <FindingsPanel check={check([finding(0, { kind: 'missing', message: 'Every component needs at least one control-implementation.' })])} />
      </I18nProvider>,
    );
    expect(cards()[0]).toHaveTextContent(de.bsi_rules_kind_missing);
    expect(cards()[0]).toHaveTextContent('Every component needs at least one control-implementation.');
  });
});
