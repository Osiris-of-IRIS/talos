// The results table: per control its objective, outcome, evidence and date (ADR-0058). Read-only on
// the detail page; with `onRecord` it is the results' table editor (PO Q10). Decision IDs: ADR-0058, ADR-0016.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { AssessmentMethodsField, AssessmentObjectiveField } from '@/features/shared/assessment/AssessmentFields';
import { ControlRef } from '@/features/shared/ControlRef';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { getReadableHeadline, getReadableId } from '@/models/readableId';
import type { ResultRow, RowRecord, RowState } from '@/data/assessmentResultsGeneration';

const STATES: RowState[] = ['not-assessed', 'satisfied', 'not-satisfied'];

interface Props {
  rows: ResultRow[];
  index: CatalogIndex | null;
  onRecord?: (controlId: string, record: RowRecord) => void;
}

export function ResultsTable({ rows, index, onRecord }: Props) {
  const { t } = useI18n();
  const [stateFilter, setStateFilter] = useState<RowState | ''>('');
  const visible = rows.filter((r) => !stateFilter || r.state === stateFilter);
  return (
    <div>
      <label>
        {t('ar_filter_state_label')}{' '}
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
      </label>
      <table className="ap-controls" data-testid="ar-results-table">
        <thead>
          <tr>
            <th>{t('ap_col_control')}</th>
            <th>{t('ap_col_objective')}</th>
            <th>{t('ar_col_outcome')}</th>
            <th>{t('ar_col_evidence')}</th>
            <th>{t('ar_col_date')}</th>
          </tr>
        </thead>
        <tbody>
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
              <tr
                key={r.controlId}
                data-testid="ar-row"
                data-control-id={r.controlId}
                data-state={r.state}
              >
                <td>
                  <ControlRef reference={r.controlId} control={control} lookedUp={!!index} />
                </td>
                <td>
                  <AssessmentObjectiveField controlId={r.controlId} name={name} parts={r.parts} />
                  <AssessmentMethodsField controlId={r.controlId} name={name} parts={r.parts} />
                </td>
                <td>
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
                </td>
                <td>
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
                          🔗 {t('ar_evidence_link')}
                        </a>
                      )}
                    </>
                  )}
                </td>
                <td>
                  {onRecord ? (
                    <input
                      type="date"
                      aria-label={t('ar_date_aria', { control: name })}
                      value={r.date}
                      disabled={off}
                      onChange={(e) => record({ date: e.target.value })}
                      data-testid="ar-date"
                    />
                  ) : (
                    r.date
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
