/**
 * Persistent sidebar navigation: logo→home link, collapsible toggle, primary nav links (shared
 * with the landing page via src/app/navigation.ts), bootstrap-assistant gating (ADR-0026, ADR-0029).
 * Covers TEST-SIDEBAR-01.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { navigationGroups } from '@/app/navigation';
import { Sidebar } from '@/app/Sidebar';
import { useAssetsStore } from '@/features/assets/store';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useAssetsStore.setState({ assets: [], assetTypes: [], loading: false, error: null, warnings: [] });
});

afterEach(() => vi.unstubAllGlobals());

describe('Sidebar in a narrow window (ADR-0029 amendment 2026-12-22)', () => {
  const windowWidth = (width: number) =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1] ?? 0),
    }));

  it.each([
    [420, false],
    [720, false],
    [721, true],
    [1440, true],
  ])('%i px wide: open at the start = %s', (width, open) => {
    windowWidth(width);
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('sidebar-nav') !== null).toBe(open);
  });

  it('opens over the page there, and closes with Escape, beside it, and on the way to a page', async () => {
    windowWidth(420);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    const toggle = () => screen.getByTestId('sidebar-toggle');
    const open = async () => {
      await user.click(toggle());
      expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
    };
    const closed = () => expect(screen.queryByTestId('sidebar-nav')).not.toBeInTheDocument();
    await open();
    await user.keyboard('{Escape}');
    closed();
    expect(toggle()).toHaveFocus();
    await open();
    await user.click(screen.getByTestId('sidebar-backdrop'));
    closed();
    await open();
    await user.click(screen.getByRole('link', { name: 'Catalogs' }));
    closed();
  });

  it('makes room when the window becomes narrow, and stands beside the page again when it becomes wide', async () => {
    let narrow = false;
    let changed = () => {};
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return narrow;
      },
      addEventListener: (_: string, listener: () => void) => (changed = listener),
      removeEventListener: () => {},
    }));
    const resize = (to: boolean) => {
      narrow = to;
      act(() => changed());
    };
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    resize(true);
    expect(screen.queryByTestId('sidebar-nav')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));
    expect(screen.getByTestId('sidebar-backdrop')).toBeInTheDocument();
    resize(false);
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-backdrop')).not.toBeInTheDocument();
  });

  it('stays open on the way to a page in a wide window', async () => {
    windowWidth(1200);
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    await userEvent.setup().click(screen.getByRole('link', { name: 'Catalogs' }));
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-backdrop')).not.toBeInTheDocument();
  });
});

describe('Sidebar', () => {
  it('renders the logo as a link to the homepage', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    const link = screen.getByTestId('sidebar-logo-link');
    expect(link).toHaveAttribute('href', '/');
    expect(link.querySelector('img')).toHaveAttribute('src');
  });

  it('renders primary nav links, and collapses/expands on toggle', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
    expect(screen.getByTestId('global-search-input')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'System security plans' })).toHaveAttribute('href', '/ssps');

    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(screen.queryByTestId('sidebar-nav')).not.toBeInTheDocument();
    // Closed, the icons still lead everywhere, by name (ADR-0082).
    const rail = within(screen.getByTestId('sidebar-rail'));
    expect(rail.getByRole('link', { name: 'System security plans' })).toHaveAttribute('title', 'System security plans');
    expect(rail.getAllByRole('link')).toHaveLength(navigationGroups(false).flatMap((g) => [...g.features, ...g.actions]).length - 1);
    expect(rail.getByTestId('sidebar-link-disabled')).toHaveAccessibleName(/SSP bootstrap assistant.*Upload an asset list first/);

    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
  });

  it('step 2 starts with the assets, as the others build on them; templates come last (ADR-0081 §1)', () => {
    const step = navigationGroups(true).find((g) => g.layer === 'Implementation')!;
    expect(step.features.map((f) => f.path)).toEqual(['/assets', '/processes', '/ssps', '/ssp-groups', '/component-definitions']);
    expect(step.actions.map((f) => f.path)).toEqual(['/bootstrap', '/component-definitions/assistant']);
  });

  it('lists the Profile creation assistant before the SSP bootstrap assistant (ADR-0032)', async () => {
    // Seed an asset so the bootstrap-assistant link is a real <a> too (otherwise it renders
    // disabled, not a link — see "renders the bootstrap-assistant link live" below).
    const db = await getDb();
    await db.put('assets', {
      assetId: 'C001',
      name: 'Test asset',
      assetType: 'client-pc',
      description: '',
      securitySensitivityLevel: '',
      informationTypes: '',
    });

    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: 'Profile creation assistant' });
    expect(link).toHaveAttribute('href', '/profiles/assistant');
    await waitFor(() => expect(screen.getByRole('link', { name: /SSP bootstrap assistant/ })).toBeInTheDocument());
    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links.indexOf('Profile creation assistant')).toBeLessThan(links.indexOf('SSP bootstrap assistant'));
  });

  it('follows the steps of the workflow, the dashboard first (ADR-0081)', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Overview',
      '1 Choose what applies',
      '2 Describe your systems',
      '3 Check and fix',
    ]);
    const links = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(links.slice(1, 9)).toEqual(['/dashboard', '/architecture', '/responsibilities', '/library', '/catalogs', '/profiles', '/mappings', '/starchart']);
  });

  it('highlights the active route', () => {
    render(
      <MemoryRouter initialEntries={['/ssps']}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'System security plans' })).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Component-definitions' })).not.toHaveClass('active');
  });

  it('renders the bootstrap-assistant link disabled (no href) when there are no assets', async () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    // Not-yet-built features (Assessment layer, Dashboard) are also always-disabled, so scope
    // to the bootstrap-assistant one specifically rather than assuming it's the only match.
    await waitFor(() => expect(screen.getAllByTestId('sidebar-link-disabled').length).toBeGreaterThan(0));
    const disabled = screen
      .getAllByTestId('sidebar-link-disabled')
      .find((el) => el.textContent === 'SSP bootstrap assistant');
    expect(disabled).toBeDefined();
    expect(screen.queryByRole('link', { name: /SSP bootstrap assistant/ })).not.toBeInTheDocument();
  });

  it('renders the bootstrap-assistant link live once an asset exists', async () => {
    const db = await getDb();
    await db.put('assets', {
      assetId: 'C001',
      name: 'Test asset',
      assetType: 'client-pc',
      description: '',
      securitySensitivityLevel: '',
      informationTypes: '',
    });

    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /SSP bootstrap assistant/ })).toHaveAttribute('href', '/bootstrap'),
    );
    expect(
      screen.queryAllByTestId('sidebar-link-disabled').some((el) => el.textContent === 'SSP bootstrap assistant'),
    ).toBe(false);
  });
});

describe('icons of the features (ADR-0082)', () => {
  it('no two features share one', () => {
    const icons = navigationGroups(true).flatMap((g) => [...g.features, ...g.actions]).map((f) => f.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
