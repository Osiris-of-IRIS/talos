/**
 * User settings module in the app (ADR-0041): language, theme and the SSP this-system toggle take
 * effect at once (no reload); the topbar controls and the settings page share one source; download
 * → clear site data → upload restores every setting (incl. the creator, ADR-0019/0033); invalid,
 * malformed and newer-version files are refused with localized errors (de/en) and change nothing;
 * unknown keys are ignored with a warning.
 * Decision IDs: ADR-0001, ADR-0041, ADR-0012, ADR-0020, ADR-0033.
 * Covers TEST-USET-03.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { getUserSettings, getUserSettingsStats, _resetUserSettingsForTests } from '@/data/userSettingsStore';
import { App } from '@/app/App';

const DIR = resolve(__dirname, '..', 'data', 'settings');
const read = (name: string) => readFileSync(join(DIR, name), 'utf-8');

function readBlob(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsText(blob);
  });
}

let blobs: Blob[] = [];
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  localStorage.clear();
  window.location.hash = '#/settings';
  blobs = [];
  globalThis.URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:x';
  });
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function renderApp() {
  const view = render(<App />);
  await screen.findByTestId('settings-page');
  return view;
}

async function upload(user: ReturnType<typeof userEvent.setup>, text: string, name = 'settings.json') {
  const input = screen.getByTestId('settings-upload-input') as HTMLInputElement;
  await user.upload(input, new File([text], name, { type: 'application/json' }));
}

describe('settings take effect without a reload', () => {
  it('language: switching on the settings page re-renders the app and the topbar switcher follows', async () => {
    const user = userEvent.setup();
    await renderApp();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Einstellungen');
    await user.selectOptions(screen.getByTestId('settings-language'), 'en');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings'));
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(screen.getByTestId('language-switcher')).toHaveValue('en');
  });

  it('theme: the settings page and the topbar toggle change data-theme at once and stay in sync', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.selectOptions(screen.getByTestId('settings-theme'), 'dark');
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));
    await user.click(screen.getByTestId('theme-toggle'));
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('light'));
    expect(screen.getByTestId('settings-theme')).toHaveValue('light');
    expect(getUserSettings().theme).toBe('light');
  });

  it('the this-system toggle defaults to on and is stored at once', async () => {
    const user = userEvent.setup();
    await renderApp();
    const box = screen.getByTestId('settings-ssp-this-system');
    expect(box).toBeChecked();
    await user.click(box);
    await waitFor(() => expect(getUserSettings().ssp.seedThisSystemComponent).toBe(false));
  });
});

describe('download → clear site data → upload restores everything', () => {
  it('round-trips language, theme, creator and the SSP setting', async () => {
    const user = userEvent.setup();
    const first = await renderApp();
    await user.selectOptions(screen.getByTestId('settings-language'), 'en');
    await user.selectOptions(screen.getByTestId('settings-theme'), 'dark');
    await user.click(screen.getByTestId('settings-ssp-this-system'));
    await user.type(screen.getByTestId('settings-creator-name'), 'Jane Doe');
    await user.type(screen.getByTestId('settings-creator-email'), 'jane@example.org');
    await user.click(screen.getByTestId('settings-save'));
    await waitFor(() => expect(getUserSettings().creator.uuid).not.toBe(''));
    const before = getUserSettings();

    await user.click(screen.getByTestId('settings-download'));
    expect(blobs).toHaveLength(1);
    const text = await readBlob(blobs[0]!);
    expect(JSON.parse(text)).toMatchObject({ format: 'talos-user-settings', version: 1, creator: { name: 'Jane Doe' } });
    first.unmount();

    // "Clear site data": a brand-new, empty database and no in-memory state.
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    _resetUserSettingsForTests();
    await renderApp();
    expect(getUserSettings().creator.name).toBe('');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Einstellungen');

    await upload(user, text);
    await waitFor(() => expect(getUserSettings()).toEqual(before));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByTestId('settings-creator-name')).toHaveValue('Jane Doe');
    expect(screen.getByTestId('settings-ssp-this-system')).not.toBeChecked();
    // The toast is worded in the language active when the upload started (German here).
    expect(await screen.findByText(/Einstellungen aus „settings.json“ wiederhergestellt/)).toBeInTheDocument();
  });
});

describe('invalid settings files: localized errors, nothing changes, no crash', () => {
  it('malformed JSON → German error in the German UI', async () => {
    const user = userEvent.setup();
    await renderApp();
    await upload(user, read('user-settings-malformed.txt'), 'kaputt.json');
    const box = await screen.findByTestId('settings-upload-errors');
    expect(within(box).getByTestId('settings-upload-error')).toHaveTextContent('Die Datei ist kein gültiges JSON.');
    expect(screen.getByTestId('settings-page')).toBeInTheDocument();
    expect(getUserSettingsStats().uploadRejected).toBe(1);
  });

  it('the invalid golden file → one localized line per field (English UI); settings unchanged', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.selectOptions(screen.getByTestId('settings-language'), 'en');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings'));
    const before = getUserSettings();
    await upload(user, read('user-settings-invalid.json'));
    const lines = (await screen.findAllByTestId('settings-upload-error')).map((l) => l.textContent);
    expect(lines).toEqual([
      'Language: "fr" is not allowed (allowed: de, en).',
      'Theme: 1 is not allowed (allowed: light, dark).',
      'Default creator › Email: Wrong type (expected string).',
      'Default creator › Party UUID: "not-a-uuid" is not a valid UUID (for example 6b1c5a0e-2f3d-4c8a-9e7b-1a2b3c4d5e6f). Leave it empty to have one generated.',
      'New SSPs › this-system component: Wrong type (expected boolean).',
      'Assessment › Months an assessment counts as current: 0 is not allowed: a whole number from 1 to 120.',
    ]);
    expect(getUserSettings()).toEqual(before);
  });

  it('a file from a newer TALOS and a non-settings file are refused with an explanation', async () => {
    const user = userEvent.setup();
    await renderApp();
    await upload(user, read('user-settings-newer-version.json'));
    expect(await screen.findByTestId('settings-upload-error')).toHaveTextContent('neueren TALOS-Version');
    await upload(user, read('../catalog-minimal.json'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-upload-error')).toHaveTextContent('keine TALOS-Einstellungsdatei'),
    );
  });

  it('unknown keys: applied, with a warning naming the ignored keys', async () => {
    const user = userEvent.setup();
    await renderApp();
    await upload(user, read('user-settings-v1-unknown-keys.json'));
    expect(await screen.findByText(/fontSize, creator.phone, ssp.autoSave/)).toBeInTheDocument();
    expect(getUserSettings().creator.name).toBe('Max Mustermann');
    expect(screen.queryByTestId('settings-upload-errors')).not.toBeInTheDocument();
  });
});

it('stored settings are applied when the app starts (new session)', async () => {
  const { updateUserSettings } = await import('@/data/userSettingsStore');
  await act(async () => {
    await updateUserSettings({ language: 'en' });
  });
  _resetUserSettingsForTests(); // in-memory state gone, row still stored
  render(<App />);
  await waitFor(() => expect(document.documentElement.getAttribute('lang')).toBe('en'));
});
