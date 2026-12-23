// The texts of the FAQ in the language shown, loaded with the page and not with the app (ADR-0093, ADR-0074).
import { useEffect, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { resolveOwnTexts, type Language, type Texts } from '@/shared/locales';

const FILES: Record<Language, () => Promise<{ default: Texts }>> = {
  de: () => import('@/locales/faq.de.json'),
  en: () => import('@/locales/faq.en.json'),
};

/** null until they are there. While another language loads, still the previous one. */
export function useFaqTexts(): Texts | null {
  const { language } = useI18n();
  const [loaded, setLoaded] = useState<Texts | null>(null);
  const [failure, setFailure] = useState<unknown>();
  useEffect(() => {
    let active = true;
    FILES[language]().then(
      (file) => active && setLoaded(resolveOwnTexts(language, file.default)),
      (error: unknown) => active && setFailure(error),
    );
    return () => {
      active = false;
    };
  }, [language]);
  // As for a page that could not be loaded: <PageLoadBoundary> says so and offers to try again.
  if (failure) throw failure;
  return loaded;
}
