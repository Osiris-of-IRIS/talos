// The analysis of a risk (ADR-0114 §5): of a control that will not be met, and of a process or an asset. It only collects; what is missing is
// checked again below. Decision IDs: ADR-0103, ADR-0114, ADR-0086, ADR-0096.
import { useEffect, useId, useState } from 'react';
import { missingInAnalysis, type AnalysisInput, type RiskFacts } from '@/data/riskAnalysis';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { PersonField } from '@/features/shared/PersonField';
import { useThreatTitles } from '@/features/shared/controlFilter/useThreatTitles';
import { useOnlyPersonWith, usePartyOf } from '@/features/poams/usePartyOf';
import { GOALS, type Goal } from '@/models/businessProcess';
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, TREATMENTS, isAbove, riskLevel, type Impact, type Likelihood, type Treatment } from '@/models/riskLevel';
import type { RiskMethod } from '@/models/riskMethod';
import { RISK_OWNER } from '@/models/signed';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useGradeTexts } from './gradeTexts';

function Choice<T extends string>({ label, hint, values, value, text, onChange, testId }: { label: string; hint?: string; values: readonly T[]; value: T | ''; text: (value: T) => string; onChange: (value: T | '') => void; testId: string }) {
  const { t } = useI18n();
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value as T | '')} data-testid={testId}>
        <option value="">{t('ci_param_choice_placeholder')}</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {text(v)}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** BSI's threats, with names when they can be loaded. */
export function Threats({ ids }: { ids: readonly string[] }) {
  const { t } = useI18n();
  const headingId = useId();
  const { titles, load } = useThreatTitles();
  // Once: the titles are the same for every control.
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="risk-threats">
      <span className="field-label" id={headingId}>{t('risks_analysis_threats')}</span>
      {ids.length === 0 ? (
        <p>{t('risks_analysis_no_threats')}</p>
      ) : (
        <ul aria-labelledby={headingId}>
          {ids.map((id) => (
            <li key={id}>{[id, titles.get(id)].filter(Boolean).join(' ')}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface AnalysisStart {
  title: string;
  threats: readonly string[];
  /** Absent: nobody has said anything yet. */
  known?: RiskFacts;
  /** Chosen as long as nobody has said it. */
  goals: readonly Goal[];
  measures: string;
  due: string;
}

/** With the name of the owner instead of the party. */
type Values = Omit<AnalysisInput, 'by' | 'threats' | 'priority'> & { by: string; priority: string };

function valuesFrom({ title, known, goals, measures, due }: AnalysisStart, owner: string): Values {
  return {
    title,
    by: known?.by || owner,
    description: known?.description ?? '',
    goals: known?.goals.length ? known.goals : goals,
    inPlace: known?.inPlace ?? '',
    likelihood: known?.likelihood ?? '',
    impact: known?.impact ?? '',
    impactReason: known?.impactReason ?? '',
    treatment: known?.treatment ?? '',
    measures: known?.measures || measures,
    due,
    residualLikelihood: known?.residual?.likelihood ?? '',
    residualImpact: known?.residual?.impact ?? '',
    priority: known?.priority ? String(known.priority) : '',
  };
}

interface Props {
  start: AnalysisStart;
  method: RiskMethod | undefined;
  /** For the register: its title can change, its measures have a day, and it can be saved half filled. */
  register?: { onSave?: (input: AnalysisInput) => void };
  onSubmit: (input: AnalysisInput) => void;
  onCancel: () => void;
}

export function AnalysisForm({ start, method, register, onSubmit, onCancel }: Props) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  const partyOf = usePartyOf();
  const owner = useOnlyPersonWith(RISK_OWNER);
  const [first] = useState(() => valuesFrom(start, owner));
  const [values, setValues] = useState(first);
  const [authorized, setAuthorized] = useState(false);
  useUnsavedChanges(values, first);
  const patch = (change: Partial<Values>) => setValues((v) => ({ ...v, ...change }));
  const { likelihood, impact, treatment, residualLikelihood, residualImpact, goals } = values;
  const matrix = method?.matrix ?? BSI_MATRIX;
  const treated = treatment !== '' && treatment !== 'accept';

  const input = (): AnalysisInput => {
    const { priority, by, ...rest } = values;
    const n = Number(priority);
    return { ...rest, by: partyOf(by), threats: start.threats, ...(Number.isInteger(n) && n > 0 ? { priority: n } : {}) };
  };
  const missing = missingInAnalysis(input(), { needsDue: register !== undefined }).map((part) => t(`risks_missing_${part}`));
  if (register && !values.title.trim()) missing.unshift(t('common_title'));
  if (treated && !authorized) missing.push(t('risks_missing_authorized'));

  /** The level that follows, and whether it meets the criteria of the institution. */
  const level = (l: Likelihood | '', i: Impact | '', testId: string, label: string) => {
    const found = l && i ? riskLevel(l, i, matrix) : undefined;
    return (
      <p aria-live="polite" data-testid={testId}>
        {found && (
          <>
            <strong>{t(label, { level: texts.level(found) })}</strong>
            {method && (isAbove(found, method.acceptable) ? <> <Icon name="warning" /> {t('risks_above_limit', { level: texts.level(method.acceptable) })}</> : <> ✓ {t('risks_within_limit')}</>)}
          </>
        )}
      </p>
    );
  };
  // A rating says who rated.
  const savable = !(likelihood || impact) || values.by.trim() !== '';

  return (
    <div data-testid="risk-analysis-form">
      {register && (
        <Field label={t('common_title')}>
          <input value={values.title} onChange={(e) => patch({ title: e.target.value })} data-testid="risk-title" />
        </Field>
      )}
      <Threats ids={start.threats} />
      <Field label={t('risks_analysis_description')}>
        <textarea rows={3} value={values.description} onChange={(e) => patch({ description: e.target.value })} data-testid="risk-description" />
      </Field>
      <fieldset data-testid="risk-goals">
        <legend>{t('risks_analysis_goals')}</legend>
        {GOALS.map((g) => (
          <label key={g}>
            <input type="checkbox" checked={goals.includes(g)} onChange={() => patch({ goals: GOALS.filter((x) => (x === g ? !goals.includes(g) : goals.includes(x))) })} data-testid={`risk-goal-${g}`} /> {t(`attribute_${g}`)}{' '}
          </label>
        ))}
      </fieldset>
      <Field label={t('risks_analysis_in_place')} hint={t('risks_analysis_in_place_hint')} optional>
        <textarea rows={2} value={values.inPlace} onChange={(e) => patch({ inPlace: e.target.value })} data-testid="risk-in-place" />
      </Field>
      <Choice<Likelihood> label={t('risks_analysis_likelihood')} hint={t('risks_analysis_rating_hint')} values={LIKELIHOODS} value={likelihood} text={texts.likelihood} onChange={(v) => patch({ likelihood: v })} testId="risk-likelihood" />
      <Choice<Impact> label={t('risks_analysis_impact')} values={IMPACTS} value={impact} text={texts.impact} onChange={(v) => patch({ impact: v })} testId="risk-impact" />
      <Field label={t('risks_analysis_impact_reason')}>
        <textarea rows={2} disabled={!impact} value={values.impactReason} onChange={(e) => patch({ impactReason: e.target.value })} data-testid="risk-impact-reason" />
      </Field>
      {level(likelihood, impact, 'risk-level', 'risks_analysis_level')}
      <Choice<Treatment> label={t('risks_analysis_treatment')} values={TREATMENTS} value={treatment} text={(v) => t(`risk_treatment_${v}`)} onChange={(v) => patch({ treatment: v })} testId="risk-treatment" />
      <Field label={t('risks_analysis_measures')} optional={treatment === 'accept'}>
        <textarea rows={2} value={values.measures} onChange={(e) => patch({ measures: e.target.value })} data-testid="risk-measures" />
      </Field>
      {treated && (
        <>
          {register && (
            <Field label={t('risks_due_measures')}>
              <input type="date" value={values.due} onChange={(e) => patch({ due: e.target.value })} data-testid="risk-due" />
            </Field>
          )}
          <fieldset aria-describedby="risk-residual-hint">
            <legend>{t('risks_residual')}</legend>
            <p>
              <small id="risk-residual-hint">{t('risks_residual_hint')}</small>
            </p>
            <Choice<Likelihood> label={t('risks_analysis_likelihood')} values={LIKELIHOODS} value={residualLikelihood} text={texts.likelihood} onChange={(v) => patch({ residualLikelihood: v })} testId="risk-residual-likelihood" />
            <Choice<Impact> label={t('risks_analysis_impact')} values={IMPACTS} value={residualImpact} text={texts.impact} onChange={(v) => patch({ residualImpact: v })} testId="risk-residual-impact" />
            {level(residualLikelihood, residualImpact, 'risk-residual-level', 'risks_residual_level')}
          </fieldset>
        </>
      )}
      <Field label={t('risks_analysis_priority')} hint={t('risks_analysis_priority_hint')} optional>
        <input type="number" min={1} step={1} value={values.priority} onChange={(e) => patch({ priority: e.target.value })} data-testid="risk-priority" />
      </Field>
      <PersonField label={t('risks_analysis_owner')} role={RISK_OWNER} value={values.by} onChange={(by) => patch({ by })} testId="risk-owner" />
      {treated && (
        <p>
          <label>
            <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} data-testid="risk-authorized" /> {t('risks_authorize')}
          </label>
        </p>
      )}
      {missing.length > 0 && <p data-testid="risk-missing"><small>{t('form_still_missing', { fields: missing.join(', ') })}</small></p>}
      {register?.onSave && (
        <p>
          <button type="button" disabled={!savable || !values.title.trim()} onClick={() => register.onSave!(input())} data-testid="risk-save">
            <Icon name="save" /> {t('risks_save_draft')}
          </button>{' '}
          {!savable && <small>{t('message_risk-owner-missing')}</small>}
        </p>
      )}
      <DialogButtons disabled={missing.length > 0} label={t('risks_analysis_submit')} onConfirm={() => onSubmit(input())} onCancel={onCancel} />
    </div>
  );
}
