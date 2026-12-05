/**
 * Lightweight i18n: flat JSON catalogs + a `t(key, params?)` context. Decision IDs: ADR-0012.
 *
 * Missing key -> English -> raw key, so a missing translation never breaks the UI. The context's
 * *default* value (used when no <I18nProvider> is mounted, e.g. isolated component tests)
 * resolves against the English catalog too — the same fallback tier, one level up. The real app
 * always mounts exactly one <I18nProvider> at the root (src/app/App.tsx), which reads the language
 * from the user settings (ADR-0041; default DEFAULT_LANGUAGE) and follows every change live.
 * Decision IDs: ADR-0012, ADR-0041.
 */
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { updateUserSettings } from '@/data/userSettingsStore';
import { useUserSettingsState } from './useUserSettings';
import en from '@/locales/en.json';
import de from '@/locales/de.json';

export type Language = 'de' | 'en';
export const SUPPORTED_LANGUAGES: Language[] = ['de', 'en'];

type Catalog = Record<string, string>;
const CATALOGS: Record<Language, Catalog> = { en, de };

export type TranslateParams = Record<string, string | number>;

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

function translate(language: Language, key: string, params?: TranslateParams): string {
  const template = CATALOGS[language][key] ?? CATALOGS.en[key] ?? key;
  return interpolate(template, params);
}

interface I18nContextValue {
  language: Language;
  t: (key: string, params?: TranslateParams) => string;
  setLanguage: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: (key, params) => translate('en', key, params),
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
  const language: Language = fixedLanguage ?? settings.language;

  useEffect(() => {
    document.documentElement.setAttribute('lang', language);
  }, [language]);

  function setLanguage(lang: Language) {
    if (!fixedLanguage) void updateUserSettings({ language: lang });
  }

  const value: I18nContextValue = {
    language,
    t: (key, params) => translate(language, key, params),
    setLanguage,
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
