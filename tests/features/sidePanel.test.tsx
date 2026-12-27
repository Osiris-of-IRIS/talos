/**
 * The panel beside the page (ADR-0113): open on a large screen unless the user closed it, over the page on a small one; what it shows on which
 * page. Decision IDs: ADR-0001, ADR-0113, ADR-0041. Covers TEST-PANEL-02.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { getUserSettingsSnapshot, updateUserSettings, _resetUserSettingsForTests } from '@/data/userSettingsStore';
import { panelPageOf } from '@/features/sidePanel/panelPage';
import { openPanelOnNextPage } from '@/features/sidePanel/usePanel';
import { PanelToggle, SidePanel } from '@/features/sidePanel/SidePanel';
import { seed, storedPlan } from './assessmentFixtures';

let wide = true;
const listeners = new Set<() => void>();
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  wide = true;
  listeners.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return wide;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
});
afterEach(() => vi.unstubAllGlobals());

let go: (to: string) => void;
function Page() {
  const navigate = useNavigate();
  go = (to) => void navigate(to);
  return (
    <>
      <PanelToggle />
      <SidePanel />
    </>
  );
}
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>);
const panel = () => screen.queryByTestId('side-panel');
const toggle = () => screen.queryByTestId('side-panel-toggle');

describe('panelPageOf', () => {
  it.each([
    ['/ssps/u1', { kind: 'document', type: 'systemSecurityPlan', uuid: 'u1' }],
    ['/ssps/u1/edit', { kind: 'document', type: 'systemSecurityPlan', uuid: 'u1' }],
    ['/poams/p/risks', { kind: 'document', type: 'planOfActionAndMilestones', uuid: 'p' }],
    ['/ssps', { kind: 'list' }],
    ['/assets', { kind: 'list' }],
    ['/dashboard', { kind: 'list' }],
  ])('%s', (path, page) => expect(panelPageOf(path)).toEqual(page));

  it.each(['/', '/starchart', '/architecture', '/bootstrap', '/ssps/new', '/ssps/excel', '/profiles/assistant', '/settings', '/faq', '/processes/u1'])('%s has no panel', (path) => expect(panelPageOf(path)).toBeNull());
});

describe('on a large screen', () => {
  it('is open; closing it is remembered, on the next page too, until it is opened again', async () => {
    const user = userEvent.setup();
    open('/ssps');
    expect(await screen.findByTestId('side-panel')).toBeInTheDocument();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(panel()!).getByRole('button', { name: 'Close the panel' }));
    await waitFor(() => expect(panel()).toBeNull());
    expect(toggle()).toHaveFocus();
    await waitFor(() => expect(getUserSettingsSnapshot().settings.views.sidePanel).toBe(false));
    act(() => go('/assets'));
    expect(panel()).toBeNull();
    await user.click(toggle()!);
    expect(await screen.findByTestId('side-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('side-panel-backdrop')).toBeNull();
  });

  it('a page without a panel has no button for it either', () => {
    open('/starchart');
    expect(panel()).toBeNull();
    expect(toggle()).toBeNull();
  });
});

describe('on a small screen', () => {
  it('is closed, opens over the page, and closes with Escape, beside it, and on the way to a page; the setting stays', async () => {
    wide = false;
    const user = userEvent.setup();
    open('/ssps');
    expect(panel()).toBeNull();
    await user.click(toggle()!);
    expect(await screen.findByTestId('side-panel')).toHaveAttribute('data-over', 'true');
    await user.keyboard('{Escape}');
    expect(panel()).toBeNull();
    expect(toggle()).toHaveFocus();
    await user.click(toggle()!);
    await user.click(screen.getByTestId('side-panel-backdrop'));
    expect(panel()).toBeNull();
    await user.click(toggle()!);
    act(() => go('/assets'));
    await waitFor(() => expect(panel()).toBeNull());
    expect(getUserSettingsSnapshot().settings.views.sidePanel).toBe(true);
  });
});

describe('a link that promises the chat', () => {
  it.each([[true], [false]])('opens the panel on the next page, on a large screen too if it was closed (large: %s)', async (large) => {
    wide = large;
    open('/settings');
    await act(() => updateUserSettings((s) => ({ ...s, views: { ...s.views, sidePanel: false } })));
    act(() => {
      openPanelOnNextPage();
      go('/ssps');
    });
    expect(await screen.findByTestId('side-panel')).toBeInTheDocument();
    act(() => go('/assets'));
    if (!large) await waitFor(() => expect(panel()).toBeNull());
  });
});

describe('content', () => {
  it('a document: what belongs to it, the next step, and the assistant for it', async () => {
    const { good } = await seed();
    const plan = await storedPlan('Run A', good.uuid);
    open(`/ssps/${good.uuid}`);
    const related = await screen.findByTestId('side-panel-related');
    expect(within(related).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual([expect.stringMatching(/^\/profiles\//), expect.stringMatching(/^\/catalogs\//), `/assessment-plans/${plan.uuid}`]);
    expect(within(screen.getByTestId('side-panel-steps')).getByRole('link')).toHaveAttribute('href', `/assessment-plans/${plan.uuid}`);
    expect(within(screen.getByTestId('side-panel-assistants')).getByRole('link')).toHaveAttribute('href', '/assessment-plans/assistant');
  });

  it('a list: what was edited last, and all assistants that can be used', async () => {
    await seed();
    open('/ssps');
    expect(within(await screen.findByTestId('side-panel-recent')).getAllByRole('link')).toHaveLength(5);
    // The bootstrap needs assets.
    expect(within(screen.getByTestId('side-panel-assistants')).getAllByRole('link')).toHaveLength(3);
  });

  it('follows what changes on the page: a deleted document is no longer offered, and many writes are read once', async () => {
    const { good } = await seed();
    open('/ssps');
    const recent = await screen.findByTestId('side-panel-recent');
    expect(within(recent).getByRole('link', { name: 'Web 1' })).toBeInTheDocument();
    const repo = ArtifactRepository.forType('systemSecurityPlan');
    const read = vi.spyOn(ArtifactRepository.prototype, 'getAll');
    await repo.delete(good.uuid);
    for (const n of [1, 2, 3, 4, 5]) await repo.create({ uuid: `y${n}`, type: 'systemSecurityPlan', origin: 'user', artifact: { ...good, uuid: `y${n}`, metadata: { ...good.metadata, title: `New ${n}` } } });
    await waitFor(() => expect(within(recent).queryByRole('link', { name: 'Web 1' })).toBeNull(), { timeout: 3000 });
    expect(read.mock.calls.length).toBeLessThanOrEqual(8); // once for each type
    read.mockRestore();
  });

  it('many of one kind: three and how many more', async () => {
    const { good } = await seed();
    const profile = ArtifactRepository.forType('profile');
    const { uuid } = (await profile.getAll())[0]!;
    const ssps = ArtifactRepository.forType('systemSecurityPlan');
    for (const n of [1, 2, 3]) await ssps.create({ uuid: `x${n}`, type: 'systemSecurityPlan', origin: 'user', artifact: { ...good, uuid: `x${n}` } });
    open(`/profiles/${uuid}`);
    const related = await screen.findByTestId('side-panel-related');
    expect(within(related).getAllByRole('link').filter((l) => /^\/ssps\/./.test(l.getAttribute('href')!))).toHaveLength(3);
    expect(within(related).getByRole('link', { name: /3 more/ })).toHaveAttribute('href', '/ssps');
  });
});
