/**
 * The homepage (ADR-0081): two doors into an empty workspace, the workflow in three steps with every feature, the state of
 * all SSPs once there are some, and the setting that chooses between them.
 * Decision IDs: ADR-0001, ADR-0081, ADR-0006, ADR-0026, ADR-0029, ADR-0066.
 * Covers TEST-LAND-01, TEST-LAND-02, TEST-LAND-03, TEST-LAND-04.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import { LandingPage } from '@/app/LandingPage';
import { heroBackgroundUrl } from '@/app/heroBackground';
import { navigationGroups } from '@/app/navigation';
import { useAssetsStore } from '@/features/assets/store';
import { useEnvironmentStore } from '@/features/assets/environmentStore';
import type { UserSettings } from '@/models/userSettings';
import type { OscalArtifactType } from '@/models/oscalBase';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  useAssetsStore.setState({ assets: [], assetTypes: [], loading: false, error: null, warnings: [] });
  useEnvironmentStore.setState(useEnvironmentStore.getInitialState());
});

const open = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
const store = (type: OscalArtifactType, uuid: string) =>
  ArtifactRepository.forType(type).create({ uuid, type, origin: 'user', artifact: { uuid, metadata: { title: uuid } } });
const addAsset = async () =>
  (await getDb()).put('assets', { assetId: 'C1', name: 'PC', assetType: 'pc', description: '', securitySensitivityLevel: '', informationTypes: '' });
const set = (change: Partial<UserSettings>) => updateUserSettings(change);
const example = async () => storeExampleDocuments(await loadExampleDocuments(), 'merge');

describe('an empty workspace (TEST-LAND-02)', () => {
  it('has a door for looking around, one for the own organization, and says how it works', async () => {
    open();
    expect(await screen.findByTestId('home-start-example')).toBeEnabled();
    expect(within(screen.getByTestId('home-start-own')).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/library', '/assets', '/ssps']);
    expect(screen.getAllByTestId('home-stage')).toHaveLength(3);
    expect(screen.getByTestId('landing-hero').style.backgroundImage).toContain(heroBackgroundUrl());
  });

  it('becomes the state of the example after one click, also when BSI cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    open();
    await userEvent.setup().click(await screen.findByTestId('home-start-example'));
    const tour = await screen.findByTestId('home-tour', {}, { timeout: 5000 });
    await waitFor(() => expect(tour).toHaveFocus());
    expect(within(tour).getByTestId('home-tour-dashboard')).toHaveAttribute('href', '/dashboard');
    expect(await screen.findByTestId('ring', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByTestId('home-start-example')).not.toBeInTheDocument();
    // Without the catalog the starchart would be empty; the page says what is missing and offers to try again.
    expect(await within(tour).findByTestId('environment-retry', {}, { timeout: 10000 })).toBeInTheDocument();
    expect(within(tour).queryByTestId('starchart-link')).not.toBeInTheDocument();
  }, 20000);
});

describe('the workflow (TEST-LAND-01)', () => {
  it('reaches every feature, in the step it belongs to, with the number of documents', async () => {
    await store('catalog', 'c1');
    await store('profile', 'p1');
    await store('profile', 'p2');
    await addAsset();
    open();
    const stages = await screen.findAllByTestId('home-stage');
    expect(stages.map((s) => s.dataset.layer)).toEqual(['Control', 'Implementation', 'Assessment']);
    await waitFor(() => expect(within(stages[0]!).getByRole('link', { name: /^Profiles/ })).toHaveTextContent('2'));
    const hrefs = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    for (const group of navigationGroups(true)) for (const { path } of [...group.features, ...group.actions]) expect(hrefs).toContain(path);
    expect(screen.getByRole('link', { name: 'Pick and tailor controls for a system or solution Profile' })).toHaveAttribute('href', '/profiles/assistant');
    expect(screen.getByRole('link', { name: 'Make a solution template Component-definition' })).toHaveAttribute('href', '/component-definitions/assistant');
    expect(screen.getByRole('link', { name: 'Set up many systems SSP' })).toHaveAttribute('href', '/bootstrap');
  });

  it('ticks the first steps that are done and points to the next', async () => {
    await store('catalog', 'c1');
    open();
    const steps = await screen.findAllByTestId('home-setup-step');
    expect(steps.map((s) => s.dataset.state)).toEqual(['done', 'next', 'open']);
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
  });

  it('explains the OSCAL background only to those who asked for it', async () => {
    await store('catalog', 'c1');
    const { unmount } = open();
    await screen.findAllByTestId('home-stage');
    expect(screen.queryByText(/Control Layer/)).not.toBeInTheDocument();
    unmount();
    await set({ expert: { showOscalDetails: true } });
    open();
    expect(await screen.findByText(/Control Layer/)).toBeInTheDocument();
    expect(screen.getByText('Control catalogs your profiles and implementations reference.')).toBeInTheDocument();
  });
});

describe('setting up many systems needs assets (TEST-LAND-03)', () => {
  it('says why it is not available', async () => {
    await store('catalog', 'c1');
    open();
    const action = await screen.findByTestId('home-action-disabled');
    expect(action).toHaveTextContent('Set up many systems SSP');
    expect(action).toHaveTextContent('Upload an asset list first');
    expect(screen.queryByRole('link', { name: /Set up many systems/ })).not.toBeInTheDocument();
  });
});

describe('the state (TEST-LAND-04)', () => {
  it('shows ring, figures, next step and the last changed documents, above the workflow', async () => {
    await example();
    const repo = ArtifactRepository.forType<{ metadata: { title: string } }>('systemSecurityPlan');
    const isms = (await repo.getAll()).find((s) => s.artifact.metadata.title === 'ISMS')!;
    await repo.update(isms.uuid, isms.artifact);
    open();
    expect(await screen.findByTestId('ring')).toBeInTheDocument();
    expect(screen.getByTestId('ring-figure-overdue')).toHaveTextContent('3');
    const next = screen.getByTestId('home-next-step');
    expect(next).toHaveTextContent('3 measures are overdue');
    expect(within(next).getByRole('link')).toHaveAttribute('href', '/poams');
    const recent = await screen.findAllByTestId('home-recent-item');
    expect(recent).toHaveLength(5);
    expect(within(recent[0]!).getByRole('link')).toHaveAttribute('href', `/ssps/${isms.uuid}`);
    expect(screen.getAllByTestId('home-stage')).toHaveLength(3);
    // The circling light belongs to the dashboard.
    expect(document.querySelector('.ring-guard')).toBeNull();
    expect(screen.getByTestId('landing-hero').style.backgroundImage).toBe('');
  });

  it('gives way to the workflow if the user prefers that, next step included', async () => {
    await example();
    await set({ views: { homepage: 'path', sidePanel: true } });
    open();
    expect(await screen.findByTestId('home-next-step')).toHaveTextContent('3 measures are overdue');
    expect(screen.queryByTestId('ring')).not.toBeInTheDocument();
  });

  it('still opens when the workspace cannot be read', async () => {
    vi.spyOn(ArtifactRepository.prototype, 'count').mockRejectedValue(new Error('blocked'));
    open();
    expect(await screen.findByTestId('home-start-own')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
