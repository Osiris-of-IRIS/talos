/**
 * Persistent sidebar navigation: logo→home link, collapsible toggle, primary nav links (shared
 * with the landing page via src/app/navigation.ts), bootstrap-assistant gating (ADR-0026, ADR-0029).
 * Covers TEST-SIDEBAR-01.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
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

  it('can be opened there', async () => {
    windowWidth(420);
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );
    await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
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
    expect(screen.getByRole('link', { name: 'System Security Plans' })).toHaveAttribute('href', '/ssps');

    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(screen.queryByTestId('sidebar-nav')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('sidebar-toggle'));
    expect(screen.getByTestId('sidebar-nav')).toBeInTheDocument();
  });

  it('lists the Profile Creation Assistant before the SSP Bootstrap Assistant (ADR-0032)', async () => {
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
    const link = await screen.findByRole('link', { name: 'Profile Creation Assistant' });
    expect(link).toHaveAttribute('href', '/profiles/assistant');
    await waitFor(() => expect(screen.getByRole('link', { name: /SSP Bootstrap Assistant/ })).toBeInTheDocument());
    const links = screen.getAllByRole('link').map((l) => l.textContent);
    expect(links.indexOf('Profile Creation Assistant')).toBeLessThan(links.indexOf('SSP Bootstrap Assistant'));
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
    expect(links.slice(1, 7)).toEqual(['/dashboard', '/library', '/catalogs', '/profiles', '/mappings', '/starchart']);
  });

  it('highlights the active route', () => {
    render(
      <MemoryRouter initialEntries={['/ssps']}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'System Security Plans' })).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Component-Definitions' })).not.toHaveClass('active');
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
      .find((el) => el.textContent === 'SSP Bootstrap Assistant');
    expect(disabled).toBeDefined();
    expect(screen.queryByRole('link', { name: /SSP Bootstrap Assistant/ })).not.toBeInTheDocument();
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
      expect(screen.getByRole('link', { name: /SSP Bootstrap Assistant/ })).toHaveAttribute('href', '/bootstrap'),
    );
    expect(
      screen.queryAllByTestId('sidebar-link-disabled').some((el) => el.textContent === 'SSP Bootstrap Assistant'),
    ).toBe(false);
  });
});
