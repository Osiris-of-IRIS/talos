/**
 * The texts of the app, one file per language, loaded on demand: a user downloads only the language they
 * read (ADR-0074 §2). `main.tsx` loads it before the first render, `<I18nProvider>` when it is changed.
 * Terms are written once, in the `term_*` entries, and other texts refer to them (ADR-0083).
 * Decision IDs: ADR-0074, ADR-0012, ADR-0083.
 */
import { logger } from './logger';

export type Language = 'de' | 'en';
export const SUPPORTED_LANGUAGES: Language[] = ['de', 'en'];
export type Texts = Record<string, string>;
type Loaders = Record<Language, () => Promise<Texts>>;

/**
 * Replaces the references in the texts of a language, as Android's `@string/…` does. `"@key"`: the text of another entry.
 * `{@name}` within a text: the term `term_name`, else the entry `name`; `{@^name}`: with a capital letter. Throws on a
 * reference to nothing and on a circle: both are mistakes in the file.
 */
export function resolveTexts(raw: Texts): Texts {
  const done = new Map<string, string>();
  const open = new Set<string>();
  const textOf = (key: string, from: string): string => {
    const known = done.get(key);
    if (known !== undefined) return known;
    const text = raw[key];
    if (text === undefined || open.has(key)) throw new Error(`Text "${from}" refers to "${key}", which ${text === undefined ? 'does not exist' : 'refers back to it'}.`);
    open.add(key);
    const resolved = /^@[\w-]+$/.test(text)
      ? textOf(text.slice(1), key)
      : text.replace(/\{@(\^?)([\w-]+)\}/g, (_, capital: string, name: string) => {
          const value = textOf(`term_${name}` in raw ? `term_${name}` : name, key);
          return capital ? value.charAt(0).toUpperCase() + value.slice(1) : value;
        });
    open.delete(key);
    done.set(key, resolved);
    return resolved;
  };
  return Object.fromEntries(Object.keys(raw).map((key) => [key, textOf(key, key)]));
}

/** The texts of a page that has files of its own, which may refer to the common ones. `language` has to be loaded. */
export function resolveOwnTexts(language: Language, raw: Texts): Texts {
  const resolved = resolveTexts({ ...texts[language], ...raw });
  return Object.fromEntries(Object.keys(raw).map((key) => [key, resolved[key]!]));
}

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
      texts[language] = resolveTexts(loaded);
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
  texts = Object.fromEntries(Object.entries(loaded).map(([language, raw]) => [language, resolveTexts(raw)]));
  pending = {};
  loaders = load;
}
