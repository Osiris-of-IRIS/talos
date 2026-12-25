// The results table: per control its objective, outcome, evidence, method and date (ADR-0058). Read-only on
// the detail page; with `onRecord` it is the results' table editor (PO Q10). Decision IDs: ADR-0058, ADR-0016, ADR-0079, ADR-0104.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { AssessmentMethodsField, AssessmentObjectiveField, MethodsUsed } from '@/features/shared/assessment/AssessmentFields';
import { useMethodLabel } from '@/features/shared/assessment/useMethodLabel';
import { ControlRef } from '@/features/shared/ControlRef';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { getReadableHeadline, getReadableId } from '@/models/readableId';
import { isFutureDay, latestToday } from '@/models/day';
import type { ResultRow, RowRecord, RowState } from '@/data/assessmentResultsGeneration';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const STATES: RowState[] = ['not-assessed', 'satisfied', 'not-satisfied'];

interface Props {
  rows: ResultRow[];
  index: CatalogIndex | null;
  onRecord?: (controlId: string, record: RowRecord) => void;
}

export function ResultsTable({ rows, index, onRecord }: Props) {
  const { t } = useI18n();
  const methodLabel = useMethodLabel();
  const [stateFilter, setStateFilter] = useState<RowState | ''>('');
  const visible = rows.filter((r) => !stateFilter || r.state === stateFilter);
  return (
    <div>
      <Field label={t('ar_filter_state_label')}>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value as RowState | '')}
          data-testid="ar-state-filter"
        >
          <option value="">{t('ar_filter_state_all')}</option>
          {STATES.map((s) => (
            <option key={s} value={s}>
              {t(`ar_state_${s.replace('-', '_')}`)}
            </option>
          ))}
        </select>
      </Field>
      <StackableTable testId="ar-results-table" columns={[t('ap_col_control'), t('ap_col_objective'), t('ar_col_outcome'), t('ar_col_evidence'), t('ar_col_method'), t('ar_col_date')]}>
        {visible.map((r) => {
          const control = index ? resolveControl(index, r.controlId)?.control : undefined;
          const name = control ? getReadableId(control) : r.controlId;
          const record = (patch: Partial<RowRecord>) =>
            onRecord?.(r.controlId, {
              state: r.state,
              evidence: r.evidence,
              evidenceHref: r.evidenceHref,
              date: r.date,
              title: control ? getReadableHeadline(control) : r.controlId,
              statementId: control?.parts?.find((p) => p.name === 'statement')?.id,
              ...patch,
            });
          const off = r.state === 'not-assessed';
          return (
            <StackRow
              key={r.controlId}
              data-testid="ar-row"
              data-control-id={r.controlId}
              data-state={r.state}
            >
              <StackCell label={t('ap_col_control')}>
                <ControlRef reference={r.controlId} control={control} lookedUp={!!index} />
              </StackCell>
              <StackCell label={t('ap_col_objective')}>
                <AssessmentObjectiveField controlId={r.controlId} name={name} parts={r.parts} />
                <AssessmentMethodsField controlId={r.controlId} name={name} parts={r.parts} />
              </StackCell>
              <StackCell label={t('ar_col_outcome')}>
                {onRecord ? (
                  <select
                    aria-label={t('ar_outcome_aria', { control: name })}
                    value={r.state}
                    onChange={(e) => record({ state: e.target.value as RowState })}
                    data-testid="ar-outcome"
                  >
                    {STATES.map((s) => (
                      <option key={s} value={s}>
                        {t(`ar_state_${s.replace('-', '_')}`)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={`ar-state ar-state--${r.state}`} data-testid="ar-outcome-view">
                    {t(`ar_state_${r.state.replace('-', '_')}`)}
                  </span>
                )}
              </StackCell>
              <StackCell label={t('ar_col_evidence')}>
                {r.notChecked !== undefined && (
                  <div data-testid="ar-not-checked">
                    <Icon name="warning" /> {t('ar_not_checked')}: <MarkupView value={r.notChecked} label={t('ar_not_checked')} />
                  </div>
                )}
                {onRecord ? (
                  <>
                    <textarea
                      aria-label={t('ar_evidence_aria', { control: name })}
                      value={r.evidence}
                      disabled={off}
                      rows={2}
                      onChange={(e) => record({ evidence: e.target.value })}
                      data-testid="ar-evidence"
                    />
                    <input
                      type="url"
                      aria-label={t('ar_evidence_link_aria', { control: name })}
                      placeholder={t('ar_evidence_link_placeholder')}
                      value={r.evidenceHref}
                      disabled={off}
                      onChange={(e) => record({ evidenceHref: e.target.value })}
                      data-testid="ar-evidence-link"
                    />
                  </>
                ) : (
                  <>
                    <MarkupView value={r.evidence} label={t('ar_col_evidence')} />
                    {r.evidenceHref && /^https?:\/\//i.test(r.evidenceHref) && (
                      <a href={r.evidenceHref} target="_blank" rel="noopener noreferrer">
                        <Icon name="link" /> {t('ar_evidence_link')}
                      </a>
                    )}
                  </>
                )}
              </StackCell>
              <StackCell label={t('ar_col_method')}>
                {onRecord && !off ? <MethodsUsed name={name} used={r.used} onChange={(methods) => record({ methods })} /> : off ? '—' : r.used.map(methodLabel).join(', ')}
                {r.tool && (
                  <small data-testid="ar-tool">
                    <br />
                    {t('ar_tool', { tool: r.tool })}
                  </small>
                )}
              </StackCell>
              <StackCell label={t('ar_col_date')}>
                {onRecord ? (
                  <>
                  <input
                    type="date"
                    aria-label={t('ar_date_aria', { control: name })}
                    value={r.date}
                    disabled={off}
                    onChange={(e) => record({ date: e.target.value })}
                    max={latestToday()}
                    aria-invalid={isFutureDay(r.date) || undefined}
                    aria-describedby={isFutureDay(r.date) ? `ar-date-${r.controlId}` : undefined}
                    data-testid="ar-date"
                  />
                  {isFutureDay(r.date) && (
                    <small role="alert" id={`ar-date-${r.controlId}`}>
                      {t('ar_date_future')}
                    </small>
                  )}
                  </>
                ) : (
                  r.date
                )}
              </StackCell>
            </StackRow>
          );
        })}
      </StackableTable>
    </div>
  );
}
