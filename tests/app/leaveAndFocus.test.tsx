/**
 * Leaving a page (ADR-0096), in the whole app: it asks before input is lost, by link, by "back" and when the tab closes; not after
 * saving and not for tabs of a page. The keyboard focus goes to the heading of a new page and returns with "back".
 * Decision IDs: ADR-0001, ADR-0096, ADR-0002. Covers TEST-LEAVE-02, TEST-FOCUS-01.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { App, createAppRouter } from '@/app/App';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { openPage } from '@/shared/openPage';

let router: ReturnType<typeof createAppRouter>;
async function open(path: string) {
  window.location.hash = `#${path}`;
  router = createAppRouter();
  render(<App router={router} />);
}
const at = () => router.state.location.pathname;
const heading = () => document.querySelector('main h1');
const closing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(async () => {
  router?.dispose();
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  await updateUserSettings({ language: 'en' });
});

describe('unsaved input', () => {
  const user = userEvent.setup();
  const typeTitle = async () => user.type(await screen.findByTestId('md-title', {}, { timeout: 5000 }), 'Mine');
  const sidebar = () => within(screen.getByRole('navigation')).getByRole('link', { name: /^Catalogs/ });

  it('nothing typed: nobody asks', async () => {
    await open('/profiles/new');
    await screen.findByTestId('md-title', {}, { timeout: 5000 });
    expect(closing()).toBe(false);
    await user.click(sidebar());
    await waitFor(() => expect(at()).toBe('/catalogs'));
  });

  it('a link asks; "Stay" keeps the input and the focus, "Leave" goes on', async () => {
    await open('/profiles/new');
    await typeTitle();
    expect(closing()).toBe(true);
    await user.click(sidebar());
    const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    expect(within(dialog).getByTestId('leave-stay')).toHaveFocus();
    await user.click(within(dialog).getByTestId('leave-stay'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(at()).toBe('/profiles/new');
    expect(screen.getByTestId('md-title')).toHaveValue('Mine');
    expect(sidebar()).toHaveFocus();
    await user.click(sidebar());
    await user.keyboard('{Escape}');
    expect(at()).toBe('/profiles/new');
    await user.click(sidebar());
    await user.click(await screen.findByTestId('leave-go'));
    await waitFor(() => expect(at()).toBe('/catalogs'));
    expect(closing()).toBe(false);
  });

  it('a page opened from a notification asks too; a tab of the page does not', async () => {
    await open('/profiles/new');
    await typeTitle();
    await user.click(screen.getByTestId('tab-imports'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => openPage('/poams'));
    expect(await screen.findByTestId('leave-dialog')).toBeInTheDocument();
  });

  it('saving leaves without a question', async () => {
    await open('/profiles/new');
    await typeTitle();
    await user.click(screen.getByTestId('save-profile'));
    await waitFor(() => expect(at()).toMatch(/^\/profiles\/[0-9a-f-]{36}$/));
    expect(screen.queryByTestId('leave-dialog')).not.toBeInTheDocument();
  });
});

describe('focus between pages', () => {
  const press = async (name: RegExp) => {
    const link = within(await screen.findByRole('main')).getAllByRole('link', { name })[0]!;
    act(() => link.focus());
    fireEvent.keyDown(link, { key: 'Enter' });
    fireEvent.click(link, { detail: 0 });
    return link.getAttribute('href');
  };
  const back = () => {
    fireEvent.keyDown(document.body, { key: 'ArrowLeft', altKey: true });
    return act(async () => void (await router.navigate(-1)));
  };

  it('by keyboard: to the heading of a new page, and back to the link; also when that takes a while', async () => {
    await open('/profiles');
    await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    const href = await press(/TALOS/);
    await waitFor(() => expect(at()).toBe('/'));
    await waitFor(() => expect(heading()).toHaveFocus());
    await back();
    await waitFor(() => expect(at()).toBe('/profiles'));
    await waitFor(() => expect(document.activeElement?.getAttribute('href')).toBe(href));
    expect(document.activeElement?.closest('main')).not.toBeNull();
  });

  it('by mouse nothing moves', async () => {
    await open('/profiles');
    await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    const user = userEvent.setup();
    await user.click(within(screen.getByRole('main')).getAllByRole('link', { name: /TALOS/ })[0]!);
    await waitFor(() => expect(at()).toBe('/'));
    await new Promise((r) => setTimeout(r, 50));
    expect(heading()).not.toHaveFocus();
  });
});

it('an error of a page is passed on, not shown on a page of the router', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { RouterProvider, createMemoryRouter } = await import('react-router-dom');
  const [route] = createAppRouter().routes;
  const Broken = () => {
    throw new Error('bug');
  };
  const broken = createMemoryRouter([{ path: '*', element: <Broken />, errorElement: route!.errorElement }]);
  expect(() => render(<RouterProvider router={broken} />)).toThrow('bug');
});
