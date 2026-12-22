/**
 * The texts of the app, one file per language, loaded on demand: a user downloads only the language they
 * read (ADR-0074 §2). `main.tsx` loads it before the first render, `<I18nProvider>` when it is changed.
 * Decision IDs: ADR-0074, ADR-0012.
 */
import { logger } from './logger';

export type Language = 'de' | 'en';
export const SUPPORTED_LANGUAGES: Language[] = ['de', 'en'];
export type Texts = Record<string, string>;
type Loaders = Record<Language, () => Promise<Texts>>;

const LOADERS: Loaders = {
  de: () => import('@/locales/de.json').then((m) => m.default),
  en: () => import('@/locales/en.json').then((m) => m.default),
};

let loaders = LOADERS;
let texts: Partial<Record<Language, Texts>> = {};
let pending: Partial<Record<Language, Promise<void>>> = {};

export const isLanguageLoaded = (language: Language) => texts[language] !== undefined;

/** Loads a language once; after a failure the next call tries again. */
export function loadLanguage(language: Language): Promise<void> {
  if (isLanguageLoaded(language)) return Promise.resolve();
  const started = performance.now();
  return (pending[language] ??= loaders[language]()
    .then((loaded) => {
      texts[language] = loaded;
    })
    .catch((error: unknown) => {
      logger.error('Texts of a language could not be loaded', ['ADR-0074'], {
        language,
        error: String(error),
        durationMs: Math.round(performance.now() - started),
      });
      throw error;
    })
    .finally(() => {
      delete pending[language];
    }));
}

/** The language to start with: the preferred one, or another if its file cannot be loaded. */
export async function loadStartLanguage(preferred: Language): Promise<Language> {
  try {
    await loadLanguage(preferred);
    return preferred;
  } catch (error) {
    for (const other of SUPPORTED_LANGUAGES.filter((l) => l !== preferred)) {
      try {
        await loadLanguage(other);
        return other;
      } catch {
        // Logged above; the first error is the one to report.
      }
    }
    throw error;
  }
}

/** The text in `language`, else in English if that is loaded, else the key. Both files have the same keys (TEST-I18N-01). */
export const translate = (language: Language, key: string): string =>
  texts[language]?.[key] ?? texts.en?.[key] ?? key;

/** Tests: which languages count as loaded, and how to load others. */
export function _setLocalesForTests(loaded: Partial<Record<Language, Texts>>, load: Loaders = LOADERS): void {
  texts = { ...loaded };
  pending = {};
  loaders = load;
}
