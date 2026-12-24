/**
 * The filter by BSI's attributes in the checklist, the target-object picker and the profile assistant.
 * Decision IDs: ADR-0001, ADR-0097, ADR-0039, ADR-0088. Covers TEST-ATTR-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import fixture from '../data/catalog-bsi-attributes.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { indexCatalogControls } from '@/data/catalogResolution';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import * as userSettingsStore from '@/data/userSettingsStore';
import { defaultUserSettings } from '@/models/userSettings';
import { getScope } from '@/models/scopeProps';
import { ControlSelectionChecklist } from '@/features/profiles/ControlSelectionChecklist';
import { ProfileCreationAssistantPage } from '@/features/profiles/ProfileCreationAssistantPage';
import { ToastProvider } from '@/shared/toast';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';

// adr_refs: ["ADR-0097"]

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn() }));
vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({
    rows: ['IT-Systeme', 'Standorte'].map((title) => ({ title, definition: '', typ: '', category: '', synonyms: '', parentUuid: undefined, uuid: title })),
    fromCache: false,
  })),
}));

const { uuid, groups } = fixture.catalog;
const artifact = {
  uuid,
  metadata: { title: fixture.catalog.metadata.title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-24T10:00:00Z' },
  groups,
} as unknown as Catalog;
const controlsById = indexCatalogControls(artifact);

beforeEach(() => {
  vi.mocked(loadThreatCatalog).mockReset().mockResolvedValue({
    rows: [{ id: 'G 0.18', title: 'Fehlplanung', definition: '', uuid: '' }],
    fromCache: false,
  });
});

const shown = () => screen.queryAllByTestId('control-checklist-item').map((li) => within(li).getByTestId('control-headline').textContent);
const option = (name: RegExp) => screen.getByRole('checkbox', { name });

function List({ controls = controlsById, initial = [] }: { controls?: Map<string, Control>; initial?: string[] }) {
  const [ids, setIds] = useState(new Set(initial));
  return (
    <ToastProvider>
      <ControlSelectionChecklist controlsById={controls} selectedIds={ids} onChange={setIds} />
      <output data-testid="ids">{[...ids].join(',')}</output>
    </ToastProvider>
  );
}

describe('checklist', () => {
  it('offers no attributes where the source has none', () => {
    render(<List controls={new Map([['x', { id: 'x', title: 'Plain' }]])} />);
    expect(screen.queryByTestId('attribute-filter')).not.toBeInTheDocument();
  });

  it('counts only the controls it offers, not withdrawn ones', () => {
    const gone = { id: 'w', title: 'Gone', props: [{ name: 'status', value: 'withdrawn' }, { name: 'sec_level', value: 'normal-SdT' }] };
    render(<List controls={new Map([...controlsById, ['w', gone]])} />);
    expect(option(/^Normal/)).toHaveAccessibleName('Normal (3)');
  });

  it('selects and deselects what is shown and keeps what a filter hides', async () => {
    const user = userEvent.setup();
    render(<List initial={['T.5']} />);
    await user.click(option(/^Normal/));
    expect(shown()).toHaveLength(3);
    expect(screen.getByTestId('control-checklist-hidden')).toHaveTextContent('1');
    await user.click(screen.getByTestId('control-checklist-select-shown'));
    expect(screen.getByTestId('ids')).toHaveTextContent('T.5,T.1,T.2,T.3');
    await user.type(screen.getByTestId('control-checklist-filter'), 'spare');
    await user.click(screen.getByTestId('control-checklist-deselect-shown'));
    expect(screen.getByTestId('ids')).toHaveTextContent('T.5,T.1,T.2');
    await user.clear(screen.getByTestId('control-checklist-filter'));
    await user.click(screen.getByTestId('attribute-filter-reset'));
    expect(shown()).toHaveLength(5);
    expect(screen.queryByTestId('control-checklist-hidden')).not.toBeInTheDocument();
  });

  it('offers threats with their names and says which controls have none', async () => {
    const user = userEvent.setup();
    render(<List />);
    expect(loadThreatCatalog).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('attribute-threats-toggle'));
    await user.click(await screen.findByRole('checkbox', { name: /G 0\.18 Fehlplanung/ }));
    expect(shown()).toEqual(['Encrypt disks', 'Build a second data centre'].map((s) => expect.stringContaining(s)));
    expect(screen.getByTestId('attribute-filter-unassigned')).toHaveTextContent(/1.*Threats/);
    await user.click(within(screen.getByTestId('attribute-filter-unassigned')).getByRole('checkbox'));
    expect(shown()).toHaveLength(3);
  });

  it('shows the ids of threats and says why when their names do not load', async () => {
    vi.mocked(loadThreatCatalog).mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    render(<List />);
    await user.click(screen.getByTestId('attribute-threats-toggle'));
    expect(await screen.findByTestId('toast')).toHaveAttribute('data-level', 'warning');
    expect(option(/^G 0\.18/)).toBeInTheDocument();
  });

  it('keeps the other attributes behind a button that says how many are in use', async () => {
    const user = userEvent.setup();
    render(<List />);
    expect(screen.queryByRole('checkbox', { name: /MUSS/ })).not.toBeInTheDocument();
    const more = screen.getByTestId('attribute-filter-more');
    await user.click(more);
    await user.click(option(/MUSS/));
    await user.click(more);
    expect(more).toHaveTextContent('(1)');
    expect(shown()).toEqual([expect.stringContaining('Name a person')]);
  });
});

describe('assistant', () => {
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid, type: 'catalog', origin: 'user', artifact });
    const settings = defaultUserSettings();
    settings.creator = { name: 'Jane', email: 'jane@example.com', uuid: '' };
    vi.spyOn(userSettingsStore, 'loadUserSettings').mockResolvedValue(settings);
  });

  async function start(user: ReturnType<typeof userEvent.setup>) {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/a']}>
          <Routes>
            <Route path="/a" element={<ProfileCreationAssistantPage />} />
            <Route path="/profiles/:uuid" element={<p data-testid="landed" />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
    await user.type(screen.getByTestId('md-title'), 'P');
    await user.type(screen.getByTestId('md-remarks-textarea'), 'R');
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Catalog with');
    await user.click(await screen.findByText('Catalog with BSI attributes'));
  }
  async function create(user: ReturnType<typeof userEvent.setup>) {
    await waitFor(() => expect(screen.getByTestId('profile-assistant-create')).toBeEnabled());
    await user.click(screen.getByTestId('profile-assistant-create'));
    await screen.findByTestId('landed');
    const [record] = await ArtifactRepository.forType<Profile>('profile').getAll();
    return record!.artifact;
  }

  it('target objects: the filter decides what goes in, and the level becomes the scope', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-target-object'));
    await user.click(await screen.findByRole('button', { name: 'IT-Systeme' }));
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('4');
    await user.click(option(/^Normal/));
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('3');
    const profile = await create(user);
    expect(profile.imports[0]!.includeControls![0]!.withIds).toEqual(['T.1', 'T.2', 'T.3']);
    expect(getScope(profile.metadata.props, 'securityLevel')).toBe('normal-SdT');
  });

  it('specific controls: no level is claimed when a selected control has another', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-by-id'));
    await user.click(option(/Shield cables/));
    await user.click(option(/^Normal/));
    await user.click(screen.getByTestId('control-checklist-select-shown'));
    const profile = await create(user);
    expect(profile.imports[0]!.includeControls![0]!.withIds).toHaveLength(4);
    expect(getScope(profile.metadata.props, 'securityLevel')).toBe('');
  });

  it('does not use the filter for "all controls"', async () => {
    const user = userEvent.setup();
    await start(user);
    await user.click(await screen.findByTestId('profile-assistant-mode-by-id'));
    await user.click(option(/^Normal/));
    await user.click(screen.getByTestId('profile-assistant-mode-all'));
    const profile = await create(user);
    expect(profile.imports[0]!.includeAll).toBeDefined();
    expect(getScope(profile.metadata.props, 'securityLevel')).toBe('');
  });
});
