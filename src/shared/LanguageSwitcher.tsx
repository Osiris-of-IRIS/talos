// Language preference dropdown (ADR-0012): lives in the topbar next to <ThemeToggle>. Says so if a
// chosen language could not be loaded (ADR-0074).
import { useEffect, useRef } from 'react';
import { useI18n, SUPPORTED_LANGUAGES, type Language } from './i18n';
import { useToast } from './toast';

const LANGUAGE_LABEL: Record<Language, string> = { en: 'English', de: 'Deutsch' };

export function LanguageSwitcher() {
  const { language, loadFailed, setLanguage, t } = useI18n();
  const { showToast } = useToast();
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (loadFailed) showToast(tRef.current('language_load_failed', { language: LANGUAGE_LABEL[loadFailed] }), 'error');
  }, [loadFailed, showToast]);

  return (
    <label className="language-switcher">
      <span className="sr-only">{t('language_switcher_label')}</span>
      <select
        data-testid="language-switcher"
        aria-label={t('language_switcher_label')}
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {LANGUAGE_LABEL[lang]}
          </option>
        ))}
      </select>
    </label>
  );
}
