// The forms for the risk of an unmet SOLLTE (ADR-0103): classify, analyse and submit, approve, send back. They only collect; what is
// missing is checked again in `riskApproval.ts`. Decision IDs: ADR-0103, ADR-0100.
import { useEffect, useId, useState } from 'react';
import { MANAGEMENT, RISK_OWNER } from '@/data/poamDecisions';
import { analyse, approve, classify, sendBack, type NonFulfilment, type RiskAnalysis } from '@/data/riskApproval';
import { useThreatTitles } from '@/features/shared/controlFilter/useThreatTitles';
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { isRealDay, monthsBefore, utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { IMPACTS, LIKELIHOODS, TREATMENTS, riskLevel, type Impact, type Likelihood, type Treatment } from '@/models/riskLevel';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { PersonField } from '@/features/shared/PersonField';
import { useOnlyPersonWith, usePartyOf } from './usePartyOf';

export interface RiskChange {
  change: (poam: PlanOfActionAndMilestones) => PlanOfActionAndMilestones;
  /** For the history of the document, not translated. */
  note: string;
  count: number;
}
interface FormProps {
  keys: readonly string[];
  onDone: (change: RiskChange) => void;
  onCancel: () => void;
}

export function ClassifyForm({ keys, kind, reason: known = '', due: knownDue = '', onDone, onCancel }: FormProps & { kind: NonFulfilment; reason?: string; due?: string }) {
  const { t } = useI18n();
  const [reason, setReason] = useState(known);
  const day = utcToday();
  const [due, setDue] = useState(knownDue >= day ? knownDue : '');
  const temporary = kind === 'temporary';
  return (
    <div data-testid="risk-classify-form">
      <p>{t('risks_classify_count', { count: keys.length })}</p>
      <Field label={t('risks_reason')} hint={t(`risks_reason_hint_${kind}`)}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="risk-reason" />
      </Field>
      {temporary && (
        <Field label={t('risks_planned')} hint={keys.length > 1 ? t('risks_planned_hint') : undefined}>
          <input type="date" value={due} min={day} onChange={(e) => setDue(e.target.value)} data-testid="risk-due" />
        </Field>
      )}
      <DialogButtons
        disabled={!reason.trim() || (temporary && (!isRealDay(due) || due < day))}
        label={t('common_save')}
        onConfirm={() => onDone({ change: (poam) => classify(poam, keys, { kind, reason, due, day }), note: `Risks: ${keys.length} classified as ${temporary ? 'not yet met' : 'will not be met'}`, count: keys.length })}
        onCancel={onCancel}
      />
    </div>
  );
}

function Choice<T extends string>({ label, hint, values, value, text, onChange, testId }: { label: string; hint?: string; values: readonly T[]; value: T | ''; text: (value: T) => string; onChange: (value: T) => void; testId: string }) {
  const { t } = useI18n();
  return (
    <Field label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} data-testid={testId}>
        {!value && <option value="">{t('ci_param_choice_placeholder')}</option>}
        {values.map((v) => (
          <option key={v} value={v}>
            {text(v)}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** What BSI names for the control, with names when they can be loaded. */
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

export function AnalysisForm({ keys, control, known, measures: planned, onDone, onCancel }: FormProps & { control: Control; known?: RiskAnalysis; measures: string }) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const owner = useOnlyPersonWith(RISK_OWNER);
  const [by, setBy] = useState(known?.by || owner);
  const [description, setDescription] = useState(known?.description ?? '');
  const [likelihood, setLikelihood] = useState<Likelihood | ''>(known?.likelihood ?? '');
  const [impact, setImpact] = useState<Impact | ''>(known?.impact ?? '');
  const [treatment, setTreatment] = useState<Treatment | ''>(known?.treatment ?? '');
  const [measures, setMeasures] = useState(known?.measures ?? planned);
  const threats = attributeValues(control, 'threats');
  const complete = by.trim() && description.trim() && likelihood && impact && treatment && (treatment === 'accept' || measures.trim());
  return (
    <div data-testid="risk-analysis-form">
      <Threats ids={threats} />
      <Field label={t('risks_analysis_description')}>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="risk-description" />
      </Field>
      <Choice label={t('risks_analysis_likelihood')} hint={t('risks_analysis_rating_hint')} values={LIKELIHOODS} value={likelihood} text={(v) => t(`risk_likelihood_${v}`)} onChange={setLikelihood} testId="risk-likelihood" />
      <Choice label={t('risks_analysis_impact')} values={IMPACTS} value={impact} text={(v) => t(`risk_impact_${v}`)} onChange={setImpact} testId="risk-impact" />
      <p aria-live="polite" data-testid="risk-level">
        {likelihood && impact && <strong>{t('risks_analysis_level', { level: t(`risk_level_${riskLevel(likelihood, impact)}`) })}</strong>}
      </p>
      <Choice label={t('risks_analysis_treatment')} values={TREATMENTS} value={treatment} text={(v) => t(`risk_treatment_${v}`)} onChange={setTreatment} testId="risk-treatment" />
      <Field label={t('risks_analysis_measures')} optional={treatment === 'accept'}>
        <textarea rows={2} value={measures} onChange={(e) => setMeasures(e.target.value)} data-testid="risk-measures" />
      </Field>
      <PersonField label={t('risks_analysis_owner')} role={RISK_OWNER} value={by} onChange={setBy} testId="risk-owner" />
      <DialogButtons
        disabled={!complete}
        label={t('risks_analysis_submit')}
        onConfirm={() => {
          if (!likelihood || !impact || !treatment) return;
          onDone({
            change: (poam) => analyse(poam, keys[0]!, { by: partyOf(by), description, threats, likelihood, impact, treatment, measures, day: utcToday() }),
            note: 'Risks: 1 analysed and submitted to the management',
            count: 1,
          });
        }}
        onCancel={onCancel}
      />
    </div>
  );
}

type ControlOf = (id: string) => Control | undefined;

export function ApproveForm({ keys, kind, controlOf, onDone, onCancel }: FormProps & { kind: NonFulfilment; controlOf: ControlOf }) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const day = utcToday();
  const [by, setBy] = useState(useOnlyPersonWith(MANAGEMENT));
  const [until, setUntil] = useState(monthsBefore(day, -12));
  const [note, setNote] = useState('');
  const [href, setHref] = useState('');
  const permanent = kind === 'permanent';
  return (
    <div data-testid="risk-approve-form">
      <p>{t(permanent ? 'risks_decide_permanent_intro' : 'risks_decide_temporary_intro')}</p>
      <p>{t('risks_classify_count', { count: keys.length })}</p>
      <PersonField label={t('risks_approval_by')} role={MANAGEMENT} value={by} onChange={setBy} testId="approve-by" />
      {permanent && (
        <Field label={t('risks_approval_until')} hint={t('risks_approval_until_hint')}>
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="approve-until" />
        </Field>
      )}
      <Field label={t('risks_approval_href')} hint={t('risks_no_login')} optional>
        <input type="url" value={href} onChange={(e) => setHref(e.target.value)} data-testid="approve-href" />
      </Field>
      <Field label={t('risks_approval_note')} optional>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="approve-note" />
      </Field>
      <DialogButtons
        disabled={!by.trim() || (permanent && (!isRealDay(until) || until <= day))}
        label={t('risks_approval_confirm')}
        onConfirm={() => onDone({ change: (poam) => approve(poam, keys, { by: partyOf(by), until, note, href, day, controlOf }), note: `Risks: ${keys.length} approved by the management`, count: keys.length })}
        onCancel={onCancel}
      />
    </div>
  );
}

export function SendBackForm({ keys, controlOf, onDone, onCancel }: FormProps & { controlOf: ControlOf }) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const [by, setBy] = useState(useOnlyPersonWith(MANAGEMENT));
  const [reason, setReason] = useState('');
  return (
    <div data-testid="risk-return-form">
      <p>{t('risks_classify_count', { count: keys.length })}</p>
      <PersonField label={t('risks_return_by')} role={MANAGEMENT} value={by} onChange={setBy} testId="return-by" />
      <Field label={t('risks_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="return-reason" />
      </Field>
      <DialogButtons
        disabled={!by.trim() || !reason.trim()}
        label={t('risks_return_title')}
        onConfirm={() => onDone({ change: (poam) => sendBack(poam, keys, { by: partyOf(by), reason, day: utcToday(), controlOf }), note: `Risks: ${keys.length} sent back by the management`, count: keys.length })}
        onCancel={onCancel}
      />
    </div>
  );
}
