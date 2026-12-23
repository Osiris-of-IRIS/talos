// The version strategies as a dropdown: next to a document's version and on the settings page (ADR-0072).
import { VERSION_STRATEGIES, type VersionStrategy } from '@/models/documentVersion';
import { useI18n } from '@/shared/i18n';

interface Props {
  value: VersionStrategy;
  onChange: (next: VersionStrategy) => void;
  testId: string;
  disabled?: boolean;
  /** For a dropdown without a visible label of its own. */
  ariaLabel?: string;
  /** Set by `<Field>`: its hint. */
  'aria-describedby'?: string;
}

export function VersionStrategySelect({ value, onChange, testId, disabled, ariaLabel, 'aria-describedby': describedBy }: Props) {
  const { t } = useI18n();
  return (
    <select
      data-testid={testId}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value as VersionStrategy)}
    >
      {VERSION_STRATEGIES.map((s) => (
        <option key={s} value={s}>
          {t(`version_strategy_${s}`)}
        </option>
      ))}
    </select>
  );
}
