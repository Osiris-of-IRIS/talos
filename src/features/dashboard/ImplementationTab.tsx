// Tab "Implementation": all controls in one bar, then each system, those that lack most first; the same by threat (ADR-0115 §4).
// Decision IDs: ADR-0115, ADR-0034, ADR-0055, ADR-0098.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { CONTROL_STATUSES } from '@/models/implementationStatus';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { percentOf } from '@/shared/ring/geometry';
import { shareText } from '@/shared/ring/state';
import { STATUS_LOOK } from '@/shared/statusLook';
import { implementationShare, type ControlCoverageSummary, type SspControlCoverage } from './controlCoverage';
import { BarRows, Card, Switch, TableButton, TotalBar, type Part } from './parts';
import { ThreatsCard, type ThreatsProps } from './ThreatsCard';

const share = (row: Pick<SspControlCoverage, 'counts' | 'total'>) => {
  const { implemented, partly, total } = implementationShare(row);
  return { implemented, partly, open: total - implemented - partly, total };
};

export function ImplementationTab({ coverage, ...threats }: { coverage: ControlCoverageSummary } & Omit<ThreatsProps, 'switcher'>) {
  const { t } = useI18n();
  const [table, setTable] = useState(false);
  // In the address, so that the way back from a catalog leads here again.
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'threats' ? 'threats' : 'systems';
  const { bySsp, workspaceTotals, notRequired } = coverage;
  if (bySsp.length === 0) return <p data-testid="dashboard-control-empty"><Icon name="empty" /> {t('ssp_empty')}</p>;

  const missing = bySsp.reduce((n, r) => n + r.missing, 0);
  const extra = bySsp.reduce((n, r) => ({ implemented: n.implemented + r.additional.implemented, total: n.total + r.additional.total }), { implemented: 0, total: 0 });
  const partsOf = (row: Pick<SspControlCoverage, 'counts' | 'total'>): Part[] => {
    const { implemented, partly, open } = share(row);
    return [
      { look: 'done', label: t('ring_implemented'), value: implemented },
      { look: 'partly', label: t('ring_partly'), value: partly },
      { look: 'rest', label: t('dashboard_part_open'), value: open },
    ];
  };
  const all = { counts: workspaceTotals, total: bySsp.reduce((n, r) => n + r.total, 0) };
  const percent = (row: Pick<SspControlCoverage, 'counts' | 'total'>) => percentOf(share(row).implemented, share(row).total);
  const switcher = (
    <Switch
      label={t('dashboard_view')}
      testId="dashboard-view"
      options={[{ id: 'systems', label: t('dashboard_view_systems') }, { id: 'threats', label: t('dashboard_view_threats') }]}
      value={view}
      onChange={(next) =>
        setParams((before) => {
          const params = new URLSearchParams(before);
          params.delete('open');
          if (next === 'threats') params.set('view', next);
          else params.delete('view');
          return params;
        }, { replace: true })
      }
    />
  );

  return (
    <div className="dash-stack">
      <Card
        title={t('dashboard_control_heading')}
        testId="dashboard-control"
        info={
          <>
            <p>{t('dashboard_control_desc')}</p>
            {workspaceTotals['not-applicable'] > 0 && <p>{t('dashboard_control_not_applicable', { count: workspaceTotals['not-applicable'] })}</p>}
            {notRequired > 0 && <p data-testid="dashboard-control-not-required">{t('dashboard_control_not_required', { count: notRequired })}</p>}
            {extra.total > 0 && <p data-testid="dashboard-control-additional">{t('ssp_additional', { part: extra.implemented, total: extra.total })}</p>}
          </>
        }
      >
        <TotalBar parts={partsOf(all)} label={t('dashboard_chart_totals_aria')} testId="dashboard-totals-chart" />
        {missing > 0 && (
          <p data-testid="dashboard-control-missing" className="dash-note">
            <Icon name="warning" /> {t('dashboard_control_missing', { count: missing })}
          </p>
        )}
      </Card>
      {view === 'threats' ? (
        <ThreatsCard {...threats} switcher={switcher} />
      ) : (
        <Card title={t('dashboard_by_system')} testId="dashboard-systems" actions={<>{switcher}<TableButton name="dashboard-control-by-ssp" open={table} onToggle={() => setTable(!table)} /></>}>
          {table ? (
            <StackableTable
              compact="named"
              testId="dashboard-control-table"
              columns={[
                t('dashboard_table_col_ssp'),
                ...CONTROL_STATUSES.map((s) => t(STATUS_LOOK[s].labelKey)),
                t('dashboard_table_col_total'),
                ...(missing > 0 ? [t('dashboard_control_col_missing')] : []),
                ...(extra.total > 0 ? [t('dashboard_control_col_additional')] : []),
              ]}
            >
              {bySsp.map((row) => (
                <StackRow key={row.uuid} data-testid={`dashboard-control-row-${row.uuid}`}>
                  <StackCell label={t('dashboard_table_col_ssp')}>{row.title}</StackCell>
                  {CONTROL_STATUSES.map((bucket) => (
                    <StackCell key={bucket} label={t(STATUS_LOOK[bucket].labelKey)}>{row.counts[bucket]}</StackCell>
                  ))}
                  <StackCell label={t('dashboard_table_col_total')}>{row.total}</StackCell>
                  {missing > 0 && <StackCell label={t('dashboard_control_col_missing')}>{row.missing}</StackCell>}
                  {extra.total > 0 && (
                    <StackCell label={t('dashboard_control_col_additional')}>
                      {row.additional.total > 0 ? `${row.additional.implemented} / ${row.additional.total}` : '–'}
                    </StackCell>
                  )}
                </StackRow>
              ))}
            </StackableTable>
          ) : (
            <BarRows
              testId="dashboard-control-bars"
              rows={[...bySsp].sort((a, b) => (percent(a) ?? 100) - (percent(b) ?? 100) || a.title.localeCompare(b.title)).map((row) => ({
                key: row.uuid,
                name: row.title,
                to: `/ssps/${row.uuid}?tab=control-implementation`,
                parts: partsOf(row),
                value: shareText(percent(row)),
                ...(row.missing > 0 ? { more: `${t('dashboard_control_col_missing')}: ${row.missing}` } : {}),
              }))}
            />
          )}
        </Card>
      )}
    </div>
  );
}
