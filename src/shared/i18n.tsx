/**
 * Lightweight i18n: flat JSON files + a `t(key, params?)` context. The files are loaded per language
 * (src/shared/locales.ts, ADR-0074); a missing key gives English if that is loaded, else the raw key, so it
 * never breaks the UI. The context's *default* value (no <I18nProvider> mounted, e.g. isolated component
 * tests) is English. The real app mounts exactly one <I18nProvider> at the root (src/app/App.tsx), which
 * reads the language from the user settings (ADR-0041) and follows every change live.
 * Decision IDs: ADR-0012, ADR-0041, ADR-0074.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { updateUserSettings } from '@/data/userSettingsStore';
import { useUserSettingsState } from './useUserSettings';
import { SUPPORTED_LANGUAGES, isLanguageLoaded, loadLanguage, translate, type Language } from './locales';

export { SUPPORTED_LANGUAGES, type Language };

export type TranslateParams = Record<string, string | number>;

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

export interface I18nContextValue {
  /** The language shown. While another one loads, still the previous one. */
  language: Language;
  /** A chosen language whose texts could not be loaded. */
  loadFailed?: Language;
  t: (key: string, params?: TranslateParams) => string;
  setLanguage: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: (key, params) => interpolate(translate('en', key), params),
  setLanguage: () => {},
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

interface I18nProviderProps {
  children: ReactNode;
  /** Test-only override: pins the language and skips the async settings read/persist. */
  language?: Language;
}

export function I18nProvider({ children, language: fixedLanguage }: I18nProviderProps) {
  // The settings store owns the preference; a change from anywhere (topbar, settings page, a
  // settings-file upload) re-renders here. A change made before the stored settings finished
  // loading is applied on top of them (updateUserSettings awaits the load), so it is never reverted.
  const { settings } = useUserSettingsState({ load: !fixedLanguage });
  const wanted: Language = fixedLanguage ?? settings.language;
  const [previous, setPrevious] = useState<Language>(
    () => SUPPORTED_LANGUAGES.find((l) => l !== wanted && isLanguageLoaded(l)) ?? wanted,
  );
  const [loadFailed, setLoadFailed] = useState<Language>();
  const [attempt, setAttempt] = useState(0);
  const language = isLanguageLoaded(wanted) ? wanted : previous;

  useEffect(() => {
    let active = true;
    loadLanguage(wanted).then(
      () => active && setPrevious(wanted),
      () => active && setLoadFailed(wanted),
    );
    return () => {
      active = false;
      setLoadFailed(undefined);
    };
  }, [wanted, attempt]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', language);
  }, [language]);

  function setLanguage(lang: Language) {
    if (fixedLanguage) return;
    setAttempt((n) => n + 1); // choosing the same language again retries a failed load
    void updateUserSettings({ language: lang });
  }

  const value: I18nContextValue = {
    language,
    ...(loadFailed ? { loadFailed } : {}),
    t: (key, params) => interpolate(translate(language, key), params),
    setLanguage,
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
