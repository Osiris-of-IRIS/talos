/**
 * Version field and its strategy dropdown in the metadata editor, and the setting for new documents
 * (ADR-0072). Decision IDs: ADR-0072, ADR-0041, ADR-0001. Covers TEST-DOCVER-03.
 */
import { useState } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { _resetDbForTests } from '@/data/db';
import { loadUserSettings } from '@/data/userSettingsStore';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { createBlankProfile } from '@/features/profiles/blank';
import { I18nProvider } from '@/shared/i18n';
import { ToastProvider } from '@/shared/toast';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

function Harness({ version }: { version: string }) {
  const [p, setP] = useState(() => {
    const blank = createBlankProfile();
    blank.metadata.version = version;
    return blank;
  });
  return (
    <I18nProvider>
      <MetadataEditor artifact={p} onChange={setP} />
    </I18nProvider>
  );
}
const field = () => screen.getByTestId<HTMLInputElement>('md-version');
const strategy = () => screen.getByTestId<HTMLSelectElement>('md-version-strategy');

describe('version field', () => {
  it('manual can be typed in; the others are set by TALOS; going back restores the version', async () => {
    const user = userEvent.setup();
    render(<Harness version="2026.1" />);
    expect(strategy().value).toBe('manual');
    expect(field().readOnly).toBe(false);
    expect(screen.queryByTestId('md-version-hint')).toBeNull();

    await user.selectOptions(strategy(), 'autosemver');
    expect(field().value).toBe('autosemver-2026.1.0');
    expect(field().readOnly).toBe(true);
    expect(screen.getByTestId('md-version-hint')).toBeVisible();

    await user.selectOptions(strategy(), 'timestamp');
    expect(field().value).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    expect(field().readOnly).toBe(true);

    await user.selectOptions(strategy(), 'manual');
    expect(field().value).toBe('2026.1');
    await user.type(field(), '1');
    expect(field().value).toBe('2026.11');
  });

  it('shows the strategy of an imported document', () => {
    render(<Harness version="2026-12-18T06:16:03.590758+00:00" />);
    expect(strategy().value).toBe('timestamp');
  });
});

it('the settings page sets the strategy of new documents (default: timestamp)', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <I18nProvider>
        <ToastProvider>
          <SettingsPage />
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
  const select = await screen.findByTestId<HTMLSelectElement>('settings-versioning');
  expect(select.value).toBe('timestamp');
  await user.selectOptions(select, 'autosemver');
  await waitFor(async () => expect((await loadUserSettings()).documents.versioning).toBe('autosemver'));
});
