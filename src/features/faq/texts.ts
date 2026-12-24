// The texts of the FAQ, one file per language, loaded when someone opens the page or searches (ADR-0093, ADR-0074).
import { resolveOwnTexts, type Language, type Texts } from '@/shared/locales';
import { FAQ } from './entries';
import { matchingIds } from './search';

const FILES: Record<Language, () => Promise<{ default: Texts }>> = {
  de: () => import('@/locales/faq.de.json'),
  en: () => import('@/locales/faq.en.json'),
};

const loaded = new Map<Language, Texts>();

export async function loadFaqTexts(language: Language): Promise<Texts> {
  const known = loaded.get(language);
  if (known) return known;
  const texts = resolveOwnTexts(language, (await FILES[language]()).default);
  loaded.set(language, texts);
  return texts;
}

/** For the search of the whole app: the best `limit` questions for `query`. */
export async function findQuestions(language: Language, query: string, limit: number): Promise<{ id: string; question: string }[]> {
  const texts = await loadFaqTexts(language);
  const ids = FAQ.flatMap((c) => c.entries.map((e) => e.id));
  return matchingIds(ids, texts, query)
    .slice(0, limit)
    .map((id) => ({ id, question: texts[`${id}.q`]! }));
}
