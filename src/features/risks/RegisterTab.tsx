// All risks in one list, with what BSI asks for in a register (ADR-0114 §3). Decision IDs: ADR-0114, ADR-0106, ADR-0115.
import { Link, useSearchParams } from 'react-router-dom';
import type { RegisterStep } from '@/data/riskRegister';
import type { RiskRow } from '@/data/riskRows';
import { isException } from '@/data/riskAnalysis';
import { matchesRiskFilter, riskFilterFrom } from '@/data/riskOverview';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import type { RiskMethod } from '@/models/riskMethod';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useGradeTexts } from './gradeTexts';
import { riskPath } from './riskPath';
import '@/shared/skipOffscreen.css';
import './risks.css';

const STEPS: readonly RegisterStep[] = ['rate', 'submit', 'decide', 'treat', 'approved', 'review', 'closed'];


export function RegisterTab({ rows, method }: { rows: readonly RiskRow[]; method: RiskMethod | undefined }) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  const [params, setParams] = useSearchParams();
  const step = STEPS.find((s) => s === params.get('step'));
  const filter = riskFilterFrom(params);
  const shown = rows.filter((r) => (step ? r.step === step : r.step !== 'closed') && matchesRiskFilter(r, filter, method?.acceptable));
  const count = (s: RegisterStep) => rows.filter((r) => r.step === s).length;
  if (rows.length === 0)
    return (
      <p className="tab-empty" data-testid="register-empty">
        <Icon name="empty" /> {t('register_empty')}
      </p>
    );
  return (
    <>
      <Field label={t('register_col_step')}>
        <select
          value={step ?? ''}
          data-testid="register-filter"
          onChange={({ target: { value } }) =>
            setParams((before) => {
              const next = new URLSearchParams(before);
              if (value) next.set('step', value);
              else next.delete('step');
              return next;
            }, { replace: true })
          }
        >
          <option value="">{t('register_filter_open', { count: rows.length - count('closed') })}</option>
          {STEPS.filter((s) => s === step || count(s) > 0).map((s) => (
            <option key={s} value={s}>
              {t(`register_step_${s}`)} ({count(s)})
            </option>
          ))}
        </select>
      </Field>
      {(filter.cell || filter.above || filter.changed) && (
        <p role="note" data-testid="register-from-dashboard">
          {filter.above && t('register_filter_above')}
          {filter.changed && t('register_filter_changed')}
          {filter.cell && t(filter.cell.after ? 'register_filter_cell_after' : 'register_filter_cell', { impact: texts.impactName(filter.cell.impact), likelihood: texts.likelihoodName(filter.cell.likelihood) })}{' '}
          <button
            type="button"
            data-testid="register-filter-clear"
            onClick={() =>
              setParams((before) => {
                const next = new URLSearchParams(before);
                for (const name of ['cell', 'after', 'above', 'changed']) next.delete(name);
                return next;
              }, { replace: true })
            }
          >
            {t('common_show_all')}
          </button>
        </p>
      )}
      {shown.length === 0 && <p role="status">{t('register_no_match')}</p>}
      {shown.length > 0 && (
        <StackableTable
          testId="register-table"
          columns={[t('register_col_risk'), t('risks_analysis_goals'), t('register_col_level'), t('risks_analysis_priority'), t('risks_analysis_owner'), t('risks_analysis_treatment'), t('register_col_step')]}
        >
          {shown.map((r) => {
            const { rating, residual, treatment, goals, priority, by } = r.facts;
            return (
              <StackRow key={`${r.poam}|${r.key}`} data-testid="register-row" data-step={r.step}>
                <StackCell label={t('register_col_risk')}>
                  <div className="skip-offscreen">
                    <Link to={riskPath(r)}>
                      {r.title.startsWith(r.number) ? r.title : `${r.number} ${r.title}`}
                    </Link>
                    <br />
                    <small>{r.subject ? t(`register_subject_${r.subject.kind}`, { name: r.subject.name }) : t('register_subject_control', { name: r.system })}</small>
                  </div>
                </StackCell>
                <StackCell label={t('risks_analysis_goals')}>{goals.map((g) => t(`attribute_${g}`)).join(', ') || '—'}</StackCell>
                <StackCell label={t('register_col_level')}>
                  {rating ? texts.level(rating.level) : '—'}
                  {residual && treatment !== 'accept' && <> → {texts.level(residual.level)}</>}
                  {isException(r.facts, method?.acceptable) && <small> <Icon name="warning" /> {t('register_above')}</small>}
                </StackCell>
                <StackCell label={t('risks_analysis_priority')}>{priority ?? '—'}</StackCell>
                <StackCell label={t('risks_analysis_owner')}>{by || '—'}</StackCell>
                <StackCell label={t('risks_analysis_treatment')}>{treatment ? t(`risk_treatment_${treatment}`) : '—'}</StackCell>
                <StackCell label={t('register_col_step')}>
                  {t(`register_step_${r.step}`)}
                  {r.changed && <small className="register-changed"><Icon name="warning" /> {t('register_changed')}</small>}
                  {r.step === 'treat' && r.due && <> · {t('risks_due', { day: r.due })}</>}
                  {(r.step === 'approved' || r.step === 'review') && r.approval && <> · {t('register_until', { day: r.approval.until })}</>}
                </StackCell>
              </StackRow>
            );
          })}
        </StackableTable>
      )}
    </>
  );
}
