/**
 * Texts are loaded per language (ADR-0074 §2): only the active one, before the first render; a switch waits
 * for its texts; a failed load keeps the old language and says so; boot falls back to the other language.
 * Decision IDs: ADR-0001, ADR-0074, ADR-0012, ADR-0083. Covers TEST-SIZE-01.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { _setLocalesForTests, isLanguageLoaded, loadLanguage, loadStartLanguage, translate } from '@/shared/locales';
import { I18nProvider, useI18n } from '@/shared/i18n';
import { de, en } from '../resolvedTexts';

const files = { en: async () => en, de: async () => de };
const offline = async () => {
  throw new Error('offline');
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
});
afterEach(() => _setLocalesForTests({ en, de }));

function Probe() {
  const { language, t, loadFailed, setLanguage } = useI18n();
  return (
    <>
      <p data-testid="probe">{`${language}:${t('common_loading')}:${loadFailed ?? '-'}`}</p>
      <button onClick={() => setLanguage('en')}>en</button>
    </>
  );
}

describe('loading', () => {
  it('loads one language once and leaves the other alone', async () => {
    const enLoader = vi.fn(files.en);
    const deLoader = vi.fn(files.de);
    _setLocalesForTests({}, { en: enLoader, de: deLoader });
    await Promise.all([loadLanguage('de'), loadLanguage('de')]);
    expect(deLoader).toHaveBeenCalledTimes(1);
    expect(enLoader).not.toHaveBeenCalled();
    expect(isLanguageLoaded('de')).toBe(true);
    expect(translate('de', 'common_loading')).toBe(de.common_loading);
  });

  it('puts the terms into the texts (ADR-0083)', async () => {
    _setLocalesForTests({}, { en: async () => ({ term_plan: 'plan', a: 'New {@plan}' }), de: files.de });
    await loadLanguage('en');
    expect(translate('en', 'a')).toBe('New plan');
  });

  it('a failed load can be tried again', async () => {
    const loader = vi.fn(offline as typeof files.en).mockImplementationOnce(offline).mockImplementation(files.en);
    _setLocalesForTests({}, { en: loader, de: files.de });
    await expect(loadLanguage('en')).rejects.toThrow('offline');
    await loadLanguage('en');
    expect(isLanguageLoaded('en')).toBe(true);
  });

  it('boot takes the other language if the preferred one cannot be loaded, and fails if neither can', async () => {
    _setLocalesForTests({}, { en: files.en, de: offline });
    expect(await loadStartLanguage('de')).toBe('en');
    _setLocalesForTests({}, { en: offline, de: offline });
    await expect(loadStartLanguage('de')).rejects.toThrow('offline');
  });

  it('a missing key falls back to English if it is there, else to the key', () => {
    _setLocalesForTests({ en: { only_en: 'x' }, de: {} });
    expect(translate('de', 'only_en')).toBe('x');
    _setLocalesForTests({ de: {} });
    expect(translate('de', 'only_en')).toBe('only_en');
  });
});

describe('switching', () => {
  it('shows the old language until the new texts are there', async () => {
    let arrive!: (texts: typeof en) => void;
    _setLocalesForTests({ de }, { en: () => new Promise((r) => (arrive = r)), de: files.de });
    render(<I18nProvider><Probe /></I18nProvider>);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(`de:${de.common_loading}:-`));
    act(() => screen.getByRole('button').click());
    await waitFor(() => expect(arrive).toBeDefined());
    expect(screen.getByTestId('probe')).toHaveTextContent(`de:${de.common_loading}:-`);
    await act(async () => arrive(en));
    expect(screen.getByTestId('probe')).toHaveTextContent(`en:${en.common_loading}:-`);
    expect(document.documentElement.lang).toBe('en');
  });

  it('keeps the old language and reports it when the texts cannot be loaded', async () => {
    _setLocalesForTests({ de }, { en: offline, de: files.de });
    render(<I18nProvider><Probe /></I18nProvider>);
    await act(async () => void (await updateUserSettings({ language: 'en' })));
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(`de:${de.common_loading}:en`));
  });
});
