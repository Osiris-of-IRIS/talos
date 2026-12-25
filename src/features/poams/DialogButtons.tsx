// Confirm and cancel of a decision about an action. Decision IDs: ADR-0101.
import { useI18n } from '@/shared/i18n';

export function DialogButtons({ disabled, label, onConfirm, onCancel }: { disabled: boolean; label: string; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  return (
    <p>
      <button type="button" data-testid="decision-confirm" disabled={disabled} onClick={onConfirm}>
        {label}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        {t('common_cancel')}
      </button>
    </p>
  );
}
