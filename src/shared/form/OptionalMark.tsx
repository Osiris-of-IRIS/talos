// "(optional)" behind the name of a field or a group of fields (ADR-0086).
import { useI18n } from '../i18n';

export function OptionalMark() {
  const { t } = useI18n();
  return <span className="optional-mark">{t('common_optional_mark')}</span>;
}
