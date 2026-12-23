/**
 * Profile creation assistant (ADR-0032 §4): metadata + source + inclusion-mode flow, the
 * target-object picker's ancestor-inclusive matching, the "product description only" filter,
 * and the by-id checklist path. Covers TEST-PROF-06.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import * as userSettingsStore from '@/data/userSettingsStore';
import { defaultUserSettings } from '@/models/userSettings';
import { ProfileCreationAssistantPage } from '@/features/profiles/ProfileCreationAssistantPage';
import { loadTargetObjectCategories } from '@/data/targetObjectCategoryLoader';
import { ToastProvider } from '@/shared/toast';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';

const rootUuid = 'aaaaaaaa-0000-4000-8000-000000000001';
const childUuid = 'aaaaaaaa-0000-4000-8000-000000000002';

vi.mock('@/data/targetObjectCategoryLoader', () => ({
  loadTargetObjectCategories: vi.fn(async () => ({
    rows: [
      { title: 'Standorte', definition: 'Physical sites', typ: '', category: '', synonyms: '', parentUuid: undefined, uuid: rootUuid },
      { title: 'Gebäude', definition: 'Buildings', typ: '', category: '', synonyms: '', parentUuid: rootUuid, uuid: childUuid },
    ],
    fromCache: false,
  })),
}));

const repo = () => ArtifactRepository.forType<Profile>('profile');
const catalogRepo = () => ArtifactRepository.forType<Catalog>('catalog');

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profiles/assistant" element={<ProfileCreationAssistantPage />} />
        <Route path="/profiles/:uuid" element={<div data-testid="detail-landed" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const catalogUuid = 'cccccccc-9999-4999-8999-999999999999';

async function seedCatalog() {
  await catalogRepo().create({
    uuid: catalogUuid,
    type: 'catalog',
    origin: 'user',
    artifact: {
      uuid: catalogUuid,
      metadata: { title: 'Grundschutz Test', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
      controls: [
        { id: 'C1', title: 'Root-tagged control', props: [{ name: 'target_object_categories', value: 'Standorte' }] },
        { id: 'C2', title: 'Child-tagged control', props: [{ name: 'target_object_categories', value: 'Gebäude' }] },
        {
          id: 'C3',
          title: 'Child-tagged, product-description control',
          props: [
            { name: 'target_object_categories', value: 'Gebäude' },
            { name: 'tags', value: 'Compliance Management, Produktbeschreibung' },
          ],
        },
        { id: 'C4', title: 'Untagged control' },
        {
          id: 'C5',
          title: 'Root-tagged control with an alt-identifier',
          props: [
            { name: 'target_object_categories', value: 'Standorte' },
            { name: 'alt-identifier', value: 'aaaaaaaa-5555-4555-8555-555555555555' },
          ],
        },
      ],
    } as Catalog,
  });
}

const otherCatalogUuid = 'cccccccc-8888-4888-8888-888888888888';

async function seedOtherCatalog() {
  await catalogRepo().create({
    uuid: otherCatalogUuid,
    type: 'catalog',
    origin: 'user',
    artifact: {
      uuid: otherCatalogUuid,
      metadata: { title: 'Other Catalog', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
      controls: [{ id: 'X1', title: 'Unrelated control' }],
    } as Catalog,
  });
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

/** Title, remarks and creator: what every profile needs here besides its source (ADR-0086). */
async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByTestId('md-title'), 'Assistant Profile');
  await user.type(screen.getByTestId('md-remarks-textarea'), 'What it is for');
  await user.type(screen.getByTestId('md-party-name'), 'Jane');
  await user.type(screen.getByTestId('md-party-email'), 'jane@example.com');
  await user.click(screen.getByTestId('md-add-party'));
  await user.selectOptions(screen.getByTestId('md-rp-role'), 'creator');
  await user.click(screen.getByLabelText('Jane'));
  await user.click(screen.getByTestId('md-add-rp'));
}

describe('metadata + source gating', () => {
  it('seeds the default creator from global settings when configured (ADR-0033)', async () => {
    await userSettingsStore.updateUserSettings({ creator: { name: 'Jane Doe', email: 'jane@example.com', uuid: '' } });
    renderAt('/profiles/assistant');
    await waitFor(() => expect(screen.getByTestId('md-creator-status')).toHaveTextContent('✓'));
    expect(screen.getByTestId('md-party')).toHaveTextContent('Jane Doe');
  });

  it('disables create until the required fields and the source are set', async () => {
    await seedCatalog();
    renderAt('/profiles/assistant');
    expect(screen.getByTestId('profile-assistant-create')).toBeDisabled();

    const user = userEvent.setup();
    await fillRequired(user);
    expect(screen.getByTestId('profile-assistant-create')).toBeDisabled();

    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    expect(screen.getByTestId('profile-assistant-create')).not.toBeDisabled();
  });
});

describe('by-id inclusion mode', () => {
  it('creates a profile with the picked control ids', async () => {
    await seedCatalog();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));

    await user.click(screen.getByTestId('profile-assistant-mode-by-id'));
    const boxes = await screen.findAllByTestId('control-checklist-checkbox');
    expect(boxes).toHaveLength(5); // C1-C5, each exactly once despite C5's alt-identifier
    await user.click(boxes[0]!);

    await user.click(screen.getByTestId('profile-assistant-create'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const rec = (await repo().getAll())[0]!;
    expect(rec.artifact.imports[0]!.includeControls?.[0]?.withIds).toEqual(['C1']);
  });

  it('clears previously-picked control ids when the source is changed to a different catalog', async () => {
    await seedCatalog();
    await seedOtherCatalog();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);

    // Pick the first catalog and select one of its controls.
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    await user.click(screen.getByTestId('profile-assistant-mode-by-id'));
    const firstBoxes = await screen.findAllByTestId('control-checklist-checkbox');
    await user.click(firstBoxes[0]!); // picks C1

    // Switch the source to an unrelated catalog that doesn't even have a control id "C1".
    await user.clear(screen.getByTestId('profile-assistant-source-picker-input'));
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Other Catalog');
    await user.click(await screen.findByText('Other Catalog'));
    await user.click(screen.getByTestId('profile-assistant-mode-by-id'));

    // The stale "C1" pick from the first catalog must not survive the source change.
    const secondBoxes = await screen.findAllByTestId('control-checklist-checkbox');
    expect(secondBoxes).toHaveLength(1); // Other Catalog only has X1
    expect(secondBoxes[0]).not.toBeChecked();

    await user.click(screen.getByTestId('profile-assistant-create'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const rec = (await repo().getAll())[0]!;
    expect(rec.artifact.imports[0]!.includeControls?.[0]?.withIds).toEqual([]);
  });
});

describe('profile source (recursive resolution, T-206, ADR-0032 §5)', () => {
  const baselineUuid = 'aaaaaaaa-0000-4000-8000-000000000099';

  async function seedBaselineProfile() {
    await repo().create({
      uuid: baselineUuid,
      type: 'profile',
      origin: 'user',
      artifact: {
        uuid: baselineUuid,
        metadata: { title: 'Baseline Profile', version: '1.0.0', oscalVersion: '1.2.2', lastModified: '2026-07-02T10:00:00Z' },
        imports: [{ href: `#${catalogUuid}`, includeAll: {} }],
      },
    });
  }

  it('by-id and target-object modes are enabled for a profile source, resolved recursively through its own catalog import', async () => {
    await seedCatalog();
    await seedBaselineProfile();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Baseline');
    await user.click(await screen.findByText('Baseline Profile'));

    expect(screen.getByTestId('profile-assistant-mode-by-id')).not.toBeDisabled();
    expect(screen.getByTestId('profile-assistant-mode-target-object')).not.toBeDisabled();

    await user.click(screen.getByTestId('profile-assistant-mode-by-id'));
    const boxes = await screen.findAllByTestId('control-checklist-checkbox');
    expect(boxes).toHaveLength(5); // the baseline profile's own resolved set (C1-C5 via its catalog import)

    await user.click(boxes[0]!);
    await user.click(screen.getByTestId('profile-assistant-create'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const rec = (await repo().getAll()).find((r) => r.artifact.metadata.title === 'Assistant Profile')!;
    expect(rec.artifact.imports[0]!.includeControls?.[0]?.withIds).toEqual(['C1']);
  });
});

describe('target-object inclusion mode', () => {
  it('selecting a child node includes controls tagged with it AND its ancestor root', async () => {
    await seedCatalog();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    await user.click(screen.getByTestId('profile-assistant-mode-target-object'));

    const nodes = await screen.findAllByTestId('target-object-node');
    expect(nodes).toHaveLength(2); // Standorte (root) + Gebäude (child)
    const childNode = screen.getByText('Gebäude');
    await user.click(childNode);

    // C1 + C5 (Standorte), C2 + C3 (Gebäude) all match; C4 (untagged) never does.
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('4');

    const rootNode = screen.getByText('Standorte');
    expect(rootNode).toHaveAttribute('data-state', 'included'); // ancestor of the selection, not itself clicked
    expect(childNode).toHaveAttribute('data-state', 'selected');

    await user.click(screen.getByTestId('profile-assistant-create'));
    await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());

    const rec = (await repo().getAll())[0]!;
    const withIds = rec.artifact.imports[0]!.includeControls?.[0]?.withIds;
    expect(withIds).toEqual(expect.arrayContaining(['C1', 'C2', 'C3', 'C5']));
    // Exactly one entry per control — C5 has an alt-identifier (ADR-0021 dual-keying in
    // indexCatalogControls) and must not appear twice (once per id form).
    expect(withIds).toHaveLength(4);
  });

  it('the "product description only" filter narrows to tagged controls', async () => {
    await seedCatalog();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    await user.click(screen.getByTestId('profile-assistant-mode-target-object'));

    await user.click(screen.getByText('Gebäude'));
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('4');

    await user.click(screen.getByTestId('target-object-product-spec-only'));
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('1');
  });

  it('deselecting a node drops ancestor inclusion unless another selection keeps it alive', async () => {
    await seedCatalog();
    const user = userEvent.setup();
    renderAt('/profiles/assistant');
    await fillRequired(user);
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    await user.click(screen.getByTestId('profile-assistant-mode-target-object'));

    const childNode = screen.getByText('Gebäude');
    await user.click(childNode);
    expect(screen.getByText('Standorte')).toHaveAttribute('data-state', 'included');

    await user.click(childNode);
    expect(screen.getByText('Standorte')).toHaveAttribute('data-state', 'none');
    expect(screen.getByTestId('target-object-match-count')).toHaveTextContent('0');
  });
});

it('says nothing about the categories once the page was left', async () => {
  let fail: (error: Error) => void = () => {};
  vi.mocked(loadTargetObjectCategories).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  const page = (shown: boolean) => (
    <ToastProvider>
      <MemoryRouter>{shown && <ProfileCreationAssistantPage />}</MemoryRouter>
    </ToastProvider>
  );
  const { rerender } = render(page(true));
  rerender(page(false));
  await act(async () => fail(new Error('offline')));
  expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
});

it('does not change its state once the page was left', async () => {
  let arrive: (settings: ReturnType<typeof defaultUserSettings>) => void = () => {};
  const load = vi.spyOn(userSettingsStore, 'loadUserSettings').mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  const { unmount } = render(
    <ToastProvider>
      <MemoryRouter>
        <ProfileCreationAssistantPage />
      </MemoryRouter>
    </ToastProvider>,
  );
  expect(load).toHaveBeenCalled();
  unmount();
  // React reads window.event for every update of a state, also of a page that is gone (where it failed: no window any more).
  const updated = vi.fn();
  Object.defineProperty(window, 'event', { configurable: true, get: updated });
  arrive(defaultUserSettings());
  await new Promise((resolve) => setTimeout(resolve, 0));
  Reflect.deleteProperty(window, 'event');
  load.mockRestore();
  expect(updated).not.toHaveBeenCalled();
});

describe('required and optional fields (ADR-0086)', () => {
  const missing = () => screen.queryByTestId('profile-assistant-missing')?.textContent ?? '';

  it('says what is still missing and creates only a complete profile', async () => {
    await seedCatalog();
    renderAt('/profiles/assistant');
    const user = userEvent.setup();
    const create = screen.getByTestId('profile-assistant-create');
    expect(missing()).toMatch(/Title, Remarks, Creator, Source/);
    expect(create).toHaveAccessibleDescription(/Title/);

    await user.type(screen.getByTestId('md-title'), 'Complete');
    await user.type(screen.getByTestId('profile-assistant-source-picker-input'), 'Grundschutz');
    await user.click(await screen.findByText('Grundschutz Test'));
    expect(missing()).toMatch(/: Remarks, Creator\.?$/);
    expect(create).toBeDisabled();

    await user.type(screen.getByTestId('md-remarks-textarea'), 'What it is for');
    expect(create).toBeDisabled();
    await user.type(screen.getByTestId('md-party-name'), 'Jane');
    await user.click(screen.getByTestId('md-add-party'));
    await user.selectOptions(screen.getByTestId('md-rp-role'), 'creator');
    await user.click(screen.getByLabelText('Jane'));
    await user.click(screen.getByTestId('md-add-rp'));
    expect(missing()).toMatch(/Creator/); // a creator needs an email address, too
    await user.type(screen.getByTestId('md-party-details-' + partyUuid()).querySelector('input')!, 'jane@example.com');
    expect(missing()).toBe('');
    expect(create).toBeEnabled();
  });

  const partyUuid = () => screen.getByTestId('md-party').querySelector('details')!.dataset.testid!.replace('md-party-details-', '');

  it('marks every other field as optional and keeps the scope fields together', () => {
    renderAt('/profiles/assistant');
    for (const id of ['md-version', 'md-language', 'md-keywords']) {
      expect(screen.getByTestId(id).closest('.field')).toHaveTextContent('(optional)');
    }
    for (const id of ['md-title', 'md-remarks-textarea', 'profile-assistant-source-picker-input']) {
      expect(screen.getByTestId(id).closest('.field')).not.toHaveTextContent('(optional)');
    }
    const scope = screen.getByRole('group', { name: 'Scope (optional)' });
    expect(scope).toContainElement(screen.getByTestId('md-scope-targetAudience'));
    expect(scope).toContainElement(screen.getByTestId('md-scope-product'));
    expect(scope).not.toContainElement(screen.getByTestId('md-keywords'));
    expect(scope.compareDocumentPosition(screen.getByTestId('md-remarks-textarea')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const id of ['md-roles', 'md-links']) expect(screen.getByTestId(id)).toHaveTextContent('(optional)');
  });
});
