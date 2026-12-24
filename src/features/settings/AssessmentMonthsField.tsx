// "An assessment counts as current for N months" (ADR-0060, PO Q5 2026-12-20): a dropdown with
// 1, 3, 6, 12 and "other …"; other opens a number field for any whole number from 1 to 120.
// An invalid number is shown as such and not saved. Decision IDs: ADR-0060, ADR-0041.
import { useEffect, useId, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import {
  ASSESSMENT_MONTHS_MAX,
  ASSESSMENT_MONTHS_MIN,
  ASSESSMENT_MONTHS_PRESETS,
} from '@/models/userSettings';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const isPreset = (n: number) => (ASSESSMENT_MONTHS_PRESETS as readonly number[]).includes(n);
const valid = (n: number) =>
  Number.isInteger(n) && n >= ASSESSMENT_MONTHS_MIN && n <= ASSESSMENT_MONTHS_MAX;

export function AssessmentMonthsField({
  value,
  disabled,
  onChange,
  'aria-describedby': describedBy,
}: {
  value: number;
  disabled?: boolean;
  onChange: (months: number) => void;
  'aria-describedby'?: string;
}) {
  const { t } = useI18n();
  const problem = useId();
  const [other, setOther] = useState(!isPreset(value));
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
    if (!isPreset(value)) setOther(true);
  }, [value]);
  const typed = Number(text);
  const typedValid = text.trim() !== '' && valid(typed);

  return (
    <div className="fields fields--bar">
      <Field label={t('settings_assessment_months_label')}>
        <select
          data-testid="settings-assessment-months-select"
          value={other ? 'other' : String(value)}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(e) => {
            if (e.target.value === 'other') {
              setOther(true);
              return;
            }
            setOther(false);
            onChange(Number(e.target.value));
          }}
        >
          {ASSESSMENT_MONTHS_PRESETS.map((m) => (
            <option key={m} value={String(m)}>
              {m} {t('settings_assessment_months_unit')}
            </option>
          ))}
          <option value="other">{t('settings_assessment_months_other')}</option>
        </select>
      </Field>
      {other && (
        <label>
          <input
            type="number"
            min={ASSESSMENT_MONTHS_MIN}
            max={ASSESSMENT_MONTHS_MAX}
            step={1}
            data-testid="settings-assessment-months-input"
            aria-label={t('settings_field_assessment_currentForMonths')}
            aria-invalid={!typedValid}
            aria-describedby={typedValid ? describedBy : problem}
            value={text}
            disabled={disabled}
            onChange={(e) => {
              setText(e.target.value);
              const n = Number(e.target.value);
              if (e.target.value.trim() !== '' && valid(n) && n !== value) onChange(n);
            }}
          />{' '}
          {t('settings_assessment_months_unit')}
          {!typedValid && (
            <small id={problem} role="alert" data-testid="settings-assessment-months-invalid">
              {' '}
              <Icon name="warning" />{' '}
              {t('settings_problem_range', {
                value: text,
                min: String(ASSESSMENT_MONTHS_MIN),
                max: String(ASSESSMENT_MONTHS_MAX),
              })}
            </small>
          )}
        </label>
      )}
    </div>
  );
}
