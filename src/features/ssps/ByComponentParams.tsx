// Parameters of one SSP by-component (ADR-0051 §6): params with a value from the profile or catalog
// are read-only; open params get a dropdown (one choice), checkboxes (several) or a text field.
// Values go to the by-component's set-parameters; an imported value outside the choices stays and
// is marked. A preview shows the by-component's statement. Decision IDs: ADR-0051, ADR-0050, ADR-0012.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { ParamRef } from '@/features/shared/ParamRef';
import { getParamName } from '@/models/readableId';
import { Statement } from '@/features/shared/Statement';
import { useParamLabels } from '@/features/shared/useParamLabels';
import { contextForControl, prosePlainText, type ParamLayer } from '@/models/paramResolution';
import {
  getSetParameterValues,
  paramChoiceProblem,
  paramEditState,
  withSetParameterValues,
  type SetParameterList,
} from '@/models/sspParameters';
import type { Control, Parameter } from '@/models/control';
import { Icon } from '@/shared/icon/Icon';

type SetParameters = { paramId: string; values?: string[] }[] | undefined;

/** Single free-text value; keeps what is typed while focused (trailing spaces), follows outside
 * changes otherwise. */
function TextValue({
  value,
  placeholder,
  onChange,
  ariaLabel,
}: {
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  ariaLabel: string;
}) {
  const [raw, setRaw] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== ref.current) setRaw(value);
  }, [value]);
  return (
    <input
      ref={ref}
      data-testid="bc-param-text"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => setRaw(value)}
    />
  );
}

interface Props {
  /** The requirement's control, resolved through the SSP's import profile (ADR-0050 §5). */
  control: Control;
  /** The requirement's own set-parameters: shown as the fallback, not edited (PO Q2). */
  requirementSetParameters?: SetParameterList;
  value: SetParameters;
  onChange: (next: SetParameters) => void;
}

export function ByComponentParams({ control, requirementSetParameters, value, onChange }: Props) {
  const { t } = useI18n();
  const labels = useParamLabels();
  const ctx = useMemo(() => contextForControl(control), [control]);
  const layers = useMemo<ParamLayer[]>(
    () => [
      { source: 'by-component', setParameters: value },
      {
        source: 'requirement',
        setParameters: requirementSetParameters
          ? [...requirementSetParameters].map((sp) => ({
              paramId: sp.paramId,
              values: sp.values ? [...sp.values] : undefined,
            }))
          : undefined,
      },
    ],
    [value, requirementSetParameters],
  );
  const params = control.params ?? [];
  if (params.length === 0) return null;

  const set = (paramId: string, values: string[]) =>
    onChange(withSetParameterValues(value, paramId, values));
  const choiceText = (c: string) => prosePlainText(c, ctx, labels);

  function editor(param: Parameter) {
    const state = paramEditState(param);
    const current = getSetParameterValues(value, param.id);
    const outOfRange = paramChoiceProblem(param, current) !== undefined;
    const aria = t('bc_param_value_aria', { id: getParamName(param) });
    const marker = outOfRange && (
      <small className="artifact-warning" data-testid="bc-param-not-a-choice">
        {' '}
        <Icon name="warning" /> {t('bc_param_not_a_choice')}
      </small>
    );
    switch (state.mode) {
      case 'fixed':
        return (
          <span data-testid="bc-param-fixed">
            {state.values.join(', ')} <small>— {t('bc_param_set_by_profile')}</small>
          </span>
        );
      case 'choice-one': {
        const extra = current.filter((v) => !state.choices.includes(v));
        return (
          <>
            <select
              data-testid="bc-param-choice"
              aria-label={aria}
              value={current[0] ?? ''}
              onChange={(e) => set(param.id, e.target.value ? [e.target.value] : [])}
            >
              <option value="">{t('modify_param_unset')}</option>
              {state.choices.map((c) => (
                <option key={c} value={c}>
                  {choiceText(c)}
                </option>
              ))}
              {extra.map((v) => (
                <option key={`extra-${v}`} value={v}>
                  {v} ({t('bc_param_not_a_choice')})
                </option>
              ))}
            </select>
            {marker}
          </>
        );
      }
      case 'choice-many':
        return (
          <>
            {state.choices.map((c) => (
              <label key={c} className="bc-param-option">
                <input
                  type="checkbox"
                  data-testid="bc-param-checkbox"
                  checked={current.includes(c)}
                  onChange={(e) =>
                    set(
                      param.id,
                      e.target.checked
                        ? state.choices.filter((x) => x === c || current.includes(x))
                        : current.filter((x) => x !== c),
                    )
                  }
                />{' '}
                {choiceText(c)}
              </label>
            ))}
            {marker}
          </>
        );
      case 'text':
        return (
          <TextValue
            value={current[0] ?? ''}
            ariaLabel={aria}
            placeholder={
              getSetParameterValues(requirementSetParameters, param.id).join(', ') ||
              getParamName(param)
            }
            onChange={(v) => set(param.id, [v])}
          />
        );
    }
  }

  return (
    <fieldset className="bc-params" data-testid="bc-params">
      <legend>λ {t('bc_params_heading')}</legend>
      <ul>
        {params.map((param) => (
          <li key={param.id} data-testid="bc-param" data-param-id={param.id}>
            <ParamRef id={param.id} param={param} />:{' '}
            {editor(param)}
          </li>
        ))}
      </ul>
      <div data-testid="bc-statement">
        <Statement control={control} layers={layers} />
      </div>
    </fieldset>
  );
}
