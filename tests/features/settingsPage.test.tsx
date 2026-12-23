/**
 * Settings page (ADR-0033 creator identity, ADR-0041 user settings module): loads/saves the
 * default creator identity, auto-generates + persists a stable uuid on first save, refuses a
 * malformed uuid with a localized error, clear button.
 * The tab "Views" holds the homepage and the OSCAL background (ADR-0081).
 * Covers TEST-SETTINGS-02, TEST-SETTINGS-03.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { _resetUserSettingsForTests, getUserSettings, updateUserSettings } from '@/data/userSettingsStore';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ToastProvider } from '@/shared/toast';

const FIXED_UUID = '0f8fad5b-d9cb-469f-a165-70867728950e';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  // Forget the previous test's settings: otherwise the page renders them as loaded, and the reload for
  // the fresh database can overwrite what the test types (CI flake, 2026-12-20).
  _resetUserSettingsForTests();
});

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

async function storedCreator() {
  return (await (await getDb()).get('settings', 'app'))?.creator as { name: string; email: string; uuid: string } | undefined;
}

describe('SettingsPage — default creator', () => {
  it('starts with empty fields and the unconfigured status when nothing is saved yet', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toHaveValue(''));
    expect(screen.getByTestId('settings-creator-status')).toHaveTextContent('Not set yet');
  });

  it('saves name+email and auto-generates a uuid when none is given, persisting it back to settings', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toBeInTheDocument());

    await user.type(screen.getByTestId('settings-creator-name'), 'Jane Doe');
    await user.type(screen.getByTestId('settings-creator-email'), 'jane@example.com');
    expect(screen.getByTestId('settings-creator-uuid')).toHaveValue('');

    await user.click(screen.getByTestId('settings-save'));
    await waitFor(() => expect(screen.getByTestId('settings-creator-uuid')).not.toHaveValue(''));

    const uuidShown = (screen.getByTestId('settings-creator-uuid') as HTMLInputElement).value;
    expect(uuidShown).toMatch(/^[0-9a-f-]{36}$/i);
    expect(screen.getByTestId('settings-creator-status')).toHaveTextContent('will have it applied automatically');

    await waitFor(async () => expect(await storedCreator()).toEqual({ name: 'Jane Doe', email: 'jane@example.com', uuid: uuidShown }));
  });

  it('reuses (does not re-mint) an already-configured uuid on a subsequent save', async () => {
    await updateUserSettings({ creator: { name: 'Jane Doe', email: 'jane@example.com', uuid: FIXED_UUID } });
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-uuid')).toHaveValue(FIXED_UUID));

    await user.clear(screen.getByTestId('settings-creator-email'));
    await user.type(screen.getByTestId('settings-creator-email'), 'jane2@example.com');
    await user.click(screen.getByTestId('settings-save'));

    await waitFor(async () => expect((await storedCreator())?.email).toBe('jane2@example.com'));
    expect((await storedCreator())?.uuid).toBe(FIXED_UUID);
  });

  it('respects a user-supplied (valid) uuid instead of generating one', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toBeInTheDocument());

    await user.type(screen.getByTestId('settings-creator-name'), 'Jane Doe');
    await user.type(screen.getByTestId('settings-creator-email'), 'jane@example.com');
    await user.type(screen.getByTestId('settings-creator-uuid'), FIXED_UUID);
    await user.click(screen.getByTestId('settings-save'));

    await waitFor(async () => expect((await storedCreator())?.uuid).toBe(FIXED_UUID));
  });

  it('refuses a malformed uuid with a localized error and keeps the stored creator (ADR-0041)', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toBeInTheDocument());

    await user.type(screen.getByTestId('settings-creator-name'), 'Jane Doe');
    await user.type(screen.getByTestId('settings-creator-email'), 'jane@example.com');
    await user.type(screen.getByTestId('settings-creator-uuid'), 'my-own-uuid');
    await user.click(screen.getByTestId('settings-save'));

    const errors = await screen.findByTestId('settings-creator-errors');
    expect(errors).toHaveTextContent('Default creator › Party UUID: "my-own-uuid" is not a valid UUID');
    expect(await storedCreator()).toBeUndefined();
    expect(getUserSettings().creator.name).toBe('');
  });

  it('clears the configured creator identity', async () => {
    await updateUserSettings({ creator: { name: 'Jane Doe', email: 'jane@example.com', uuid: FIXED_UUID } });
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toHaveValue('Jane Doe'));

    await user.click(screen.getByTestId('settings-clear'));
    await waitFor(() => expect(screen.getByTestId('settings-creator-name')).toHaveValue(''));

    expect(await storedCreator()).toEqual({ name: '', email: '', uuid: '' });
  });
});

describe('SettingsPage — assessment currency (ADR-0060, PO Q5)', () => {
  it('offers 1, 3, 6, 12 months and any whole number; an invalid number is shown and not saved', async () => {
    const user = userEvent.setup();
    renderPage();
    const select = await screen.findByTestId('settings-assessment-months-select');
    expect(select).toHaveValue('12');
    expect([...(select as HTMLSelectElement).options].map((o) => o.value)).toEqual(['1', '3', '6', '12', 'other']);

    await user.selectOptions(select, '6');
    await waitFor(() => expect(getUserSettings().assessment.currentForMonths).toBe(6));

    await user.selectOptions(select, 'other');
    const input = screen.getByTestId('settings-assessment-months-input');
    await user.clear(input);
    await user.type(input, '18');
    await waitFor(() => expect(getUserSettings().assessment.currentForMonths).toBe(18));

    await user.clear(input);
    await user.type(input, '0');
    expect(screen.getByTestId('settings-assessment-months-invalid')).toBeInTheDocument();
    expect(getUserSettings().assessment.currentForMonths).toBe(18);
  });
});

describe('SettingsPage — views (ADR-0081)', () => {
  it('chooses the homepage and the OSCAL background, at once', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('tab-views'));
    expect(screen.getByRole('radio', { name: /^Automatic/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /^The state/ }));
    await user.click(screen.getByTestId('settings-oscal-expert'));
    await waitFor(() => expect(getUserSettings()).toMatchObject({ views: { homepage: 'state' }, expert: { showOscalDetails: true } }));
  });
});
