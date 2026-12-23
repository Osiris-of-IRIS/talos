// Note shown when a document is written in another language than the UI. Decision IDs: ADR-0045, ADR-0012.
import { useI18n } from '@/shared/i18n';
import { languageDiffers, primaryLanguage } from '@/models/documentProps';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  /** the document's language tag (`getDocumentLanguage`), if it has one */
  language: string | undefined;
  /** a short `🌐 de` marker with the full note as tooltip (for list rows) */
  compact?: boolean;
}

function languageName(code: string, inLanguage: string): string {
  try {
    return new Intl.DisplayNames([inLanguage], { type: 'language', fallback: 'code' }).of(code) ?? code;
  } catch {
    return code; // a malformed tag: show it as written
  }
}

export function LanguageNote({ language, compact }: Props) {
  const { t, language: ui } = useI18n();
  if (!language || !languageDiffers(language, ui)) return null;
  const text = t('language_note', {
    language: languageName(primaryLanguage(language), ui),
    tag: language,
    ui: languageName(ui, ui),
  });
  if (compact) {
    return (
      <small data-testid="language-note" title={text}>
        <Icon name="language" /> {language}
        <span className="sr-only"> {text}</span>
      </small>
    );
  }
  return (
    <p data-testid="language-note" role="note">
      <Icon name="language" /> {text}
    </p>
  );
}
