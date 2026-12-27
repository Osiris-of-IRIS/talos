// Tab "Risks": four figures, the matrix today or after the measures, and the highest risks (ADR-0115 §3). Each of them leads to the register
// with the same filter. Decision IDs: ADR-0115, ADR-0114.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { remainingLevel } from '@/data/riskAnalysis';
import { riskFilterParams, riskOverview, type RiskMatrixCells } from '@/data/riskOverview';
import type { RiskRow } from '@/data/riskRows';
import { useGradeTexts } from '@/features/risks/gradeTexts';
import type { RiskWorkspace } from '@/features/risks/riskData';
import { riskPath } from '@/features/risks/riskPath';
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, RISK_LEVELS, riskLevel, type Impact, type Likelihood } from '@/models/riskLevel';
import type { RiskMethod } from '@/models/riskMethod';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Tip } from '@/shared/Tip';
import { useTooltip } from '@/shared/useTooltip';
import { Card, Figure, Switch } from './parts';

const registerPath = (params: Record<string, string>) => `/risks?${new URLSearchParams(params).toString()}`;
/** In a tooltip; the register has them all. */
const NAMED = 5;

/** By name, for a tooltip. */
function Names({ rows }: { rows: readonly RiskRow[] }) {
  const { t } = useI18n();
  return (
    <>
      {rows.slice(0, NAMED).map((r) => (
        <span key={`${r.poam}|${r.key}`} className="dash-tip-part">{r.title}</span>
      ))}
      {rows.length > NAMED && <small>{t('dashboard_more', { count: rows.length - NAMED })}</small>}
    </>
  );
}

function Cell({ rows, impact, likelihood, after, method }: { rows: readonly RiskRow[]; impact: Impact; likelihood: Likelihood; after: boolean; method: RiskMethod | undefined }) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  const tooltip = useTooltip();
  const level = riskLevel(likelihood, impact, method?.matrix ?? BSI_MATRIX);
  if (rows.length === 0) return <td data-level={level} data-empty />;
  const label = t('dashboard_matrix_cell', { count: rows.length, level: texts.level(level) });
  return (
    <td data-level={level}>
      <Link
        to={registerPath(riskFilterParams({ cell: { impact, likelihood, after } }))}
        aria-label={`${label}: ${texts.impactName(impact)}, ${texts.likelihoodName(likelihood)}`}
        data-testid={`matrix-${impact}-${likelihood}`}
        {...tooltip.owner}
      >
        {rows.length}
        <Tip tooltip={tooltip}>
          <strong>{label}</strong>
          <Names rows={rows} />
        </Tip>
      </Link>
    </td>
  );
}

function Matrix({ cells, after, method }: { cells: RiskMatrixCells; after: boolean; method: RiskMethod | undefined }) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  return (
    <>
      <table className="dash-matrix" aria-label={t(after ? 'dashboard_matrix_after_aria' : 'dashboard_matrix_before_aria')} data-testid="dashboard-matrix">
        <tbody>
          {[...IMPACTS].reverse().map((impact) => (
            <tr key={impact}>
              <th scope="row">{texts.impactName(impact)}</th>
              {LIKELIHOODS.map((likelihood) => (
                <Cell key={likelihood} rows={cells[impact][likelihood]} impact={impact} likelihood={likelihood} after={after} method={method} />
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            {LIKELIHOODS.map((l) => (
              <th key={l} scope="col">{texts.likelihoodName(l)}</th>
            ))}
          </tr>
        </tfoot>
      </table>
      <ul className="dash-legend">
        {RISK_LEVELS.map((level) => (
          <li key={level}>
            <span className="dash-swatch" data-level={level} aria-hidden="true" /> {texts.level(level)}
          </li>
        ))}
      </ul>
    </>
  );
}

const HIGHEST = 4;

export function RisksTab({ risks: { rows, method, missing } }: { risks: RiskWorkspace }) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  const [picture, setPicture] = useState<'before' | 'after'>('before');
  const overview = useMemo(() => riskOverview(rows, method?.acceptable), [rows, method]);
  const { active, unrated, above, highest } = overview;
  const decide = rows.filter((r) => r.step === 'decide');
  const without = missing.processes.filter((p) => p.risks === 0);
  const allowed = above?.filter((r) => r.step === 'treat' || r.step === 'approved').length ?? 0;
  if (active === 0 && without.length === 0)
    return (
      <p className="tab-empty" data-testid="dashboard-risks-empty">
        <Icon name="empty" /> {t('dashboard_risks_empty')} <Link to="/risks">{t('register_heading')}</Link>
      </p>
    );
  return (
    <div className="dash-stack">
      <div className="dash-figures">
        <Figure testId="figure-risks" to="/risks" label={t('landing_feature_risks')} value={active} detail={unrated > 0 ? t('dashboard_risks_unrated', { count: unrated }) : t('dashboard_risks_all_rated')} />
        <Figure
          testId="figure-above"
          to={above ? registerPath(riskFilterParams({ above: true })) : '/risks?tab=method'}
          label={t('dashboard_risks_above')}
          value={above?.length ?? '–'}
          alarm={(above?.length ?? 0) > allowed}
          detail={!above ? t('dashboard_risks_no_limit') : allowed > 0 ? t('dashboard_risks_allowed', { count: allowed }) : t('dashboard_risks_after')}
          more={above && above.length > 0 ? <><Names rows={above} /><small>{t('dashboard_risks_limit', { level: texts.level(method!.acceptable) })}</small></> : undefined}
        />
        <Figure testId="figure-decide" to="/risks?step=decide" label={t('dashboard_risks_decide')} value={decide.length} detail={t('dashboard_risks_management')} more={decide.length > 0 ? <Names rows={decide} /> : undefined} />
        <Figure
          testId="figure-missing"
          to="/risks?tab=missing"
          label={t('missing_tab')}
          value={without.length}
          detail={t('dashboard_risks_missing')}
          more={without.length > 0 ? without.slice(0, NAMED).map(({ process }) => <span key={process.uuid} className="dash-tip-part">{process.id} {process.name}</span>) : undefined}
        />
      </div>
      <div className="dash-columns">
        <Card
          title={t('dashboard_matrix')}
          testId="dashboard-matrix-card"
          info={
            <>
              <p>{t('dashboard_matrix_info')}</p>
              {unrated > 0 && <p>{t('dashboard_matrix_unrated', { count: unrated })}</p>}
            </>
          }
          actions={
            <Switch
              label={t('dashboard_matrix_when')}
              testId="matrix-when"
              options={[{ id: 'before', label: t('dashboard_matrix_before') }, { id: 'after', label: t('dashboard_matrix_after') }]}
              value={picture}
              onChange={setPicture}
            />
          }
        >
          <Matrix cells={overview[picture]} after={picture === 'after'} method={method} />
        </Card>
        <Card title={t('dashboard_highest')} testId="dashboard-highest">
          {highest.length === 0 ? (
            <p>{t('dashboard_highest_none')}</p>
          ) : (
            <ul className="dash-list">
              {highest.slice(0, HIGHEST).map((r) => {
                const [before, after] = [r.facts.rating!.level, remainingLevel(r.facts)!];
                return (
                  <li key={`${r.poam}|${r.key}`}>
                    <Link to={riskPath(r)} data-testid="highest-risk">
                      <span>{r.title}</span>
                      <small>
                        <span className="dash-swatch" data-level={before} aria-hidden="true" /> {texts.level(before)}
                        {r.facts.residual && <> → <span className="dash-swatch" data-level={after} aria-hidden="true" /> {texts.level(after)}</>}
                      </small>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="dash-more"><Link to="/risks">{t('dashboard_open_register')} →</Link></p>
        </Card>
      </div>
    </div>
  );
}
