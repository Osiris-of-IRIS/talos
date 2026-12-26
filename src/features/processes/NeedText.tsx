// The protection need as a word; "high" stands out by its weight and a sign, not by colour alone. Decision IDs: ADR-0110, ADR-0078.
import type { Need } from '@/models/businessProcess';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export function NeedText({ need }: { need: Need | undefined }) {
  const { t } = useI18n();
  if (!need) return <>—</>;
  return need === 'high' ? (
    <span className="need-high">
      <Icon name="warning" /> {t('need_high')}
    </span>
  ) : (
    <>{t('need_normal')}</>
  );
}
