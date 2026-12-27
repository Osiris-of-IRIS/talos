// The forms for the risk of an unmet SOLLTE (ADR-0103): classify, analyse and submit, approve, send back. They only collect; what is
// missing is checked again in `riskApproval.ts`. Decision IDs: ADR-0103, ADR-0100, ADR-0114.
import { useState } from 'react';
import type { RiskFacts } from '@/data/riskAnalysis';
import { analyse, approve, classify, sendBack, type NonFulfilment } from '@/data/riskApproval';
import { AnalysisForm } from '@/features/risks/AnalysisForm';
import { ApprovalForm, ReturnForm } from '@/features/risks/DecisionForms';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { GOALS } from '@/models/businessProcess';
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { isRealDay, utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { RiskLevel } from '@/models/riskLevel';
import type { RiskMethod } from '@/models/riskMethod';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';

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

type ControlOf = (id: string) => Control | undefined;

/** The analysis of a control that will not be met. `measures`: what the action says so far. */
export function ControlAnalysisForm({ keys, control, known, method, measures, onDone, onCancel }: FormProps & { control: Control; known?: RiskFacts; method: RiskMethod | undefined; measures: string }) {
  const threats = attributeValues(control, 'threats');
  // BSI rates how much a control does for a goal: 0 is nothing.
  const goals = GOALS.filter((g) => attributeValues(control, g).some((v) => v !== '0'));
  return (
    <AnalysisForm
      start={{ title: '', threats, goals, measures, due: '', ...(known ? { known } : {}) }}
      method={method}
      onSubmit={(input) => onDone({ change: (poam) => analyse(poam, keys[0]!, { ...input, day: utcToday(), ...(method ? { matrix: method.matrix } : {}) }), note: 'Risks: 1 analysed and submitted to the management', count: 1 })}
      onCancel={onCancel}
    />
  );
}

/** `exception`: what remains does not meet the acceptance criteria. */
export function ApproveForm({ keys, kind, acceptable, exception, controlOf, onDone, onCancel }: FormProps & { kind: NonFulfilment; acceptable: RiskLevel | undefined; exception: boolean; controlOf: ControlOf }) {
  const { t } = useI18n();
  const permanent = kind === 'permanent';
  return (
    <ApprovalForm
      ends={permanent}
      needsReason={exception}
      onConfirm={(approval) => onDone({ change: (poam) => approve(poam, keys, { ...approval, controlOf, ...(acceptable ? { acceptable } : {}) }), note: `Risks: ${keys.length} approved by the management`, count: keys.length })}
      onCancel={onCancel}
    >
      <p>{t(permanent ? 'risks_decide_permanent_intro' : 'risks_decide_temporary_intro')}</p>
      <p>{t('risks_classify_count', { count: keys.length })}</p>
    </ApprovalForm>
  );
}

export function SendBackForm({ keys, controlOf, onDone, onCancel }: FormProps & { controlOf: ControlOf }) {
  const { t } = useI18n();
  return (
    <ReturnForm onConfirm={(answer) => onDone({ change: (poam) => sendBack(poam, keys, { ...answer, controlOf }), note: `Risks: ${keys.length} sent back by the management`, count: keys.length })} onCancel={onCancel}>
      <p>{t('risks_classify_count', { count: keys.length })}</p>
    </ReturnForm>
  );
}
