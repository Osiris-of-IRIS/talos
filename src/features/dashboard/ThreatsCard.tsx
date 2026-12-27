// How far the systems meet the controls against each elementary threat: on average, by threat, by system (ADR-0035). It says nothing about
// risks, so it stands with the implementation (ADR-0115 §4). BSI's threats are read when it opens. Decision IDs: ADR-0035, ADR-0039, ADR-0115.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { StoredArtifact } from '@/data/db';
import type { FailedControls } from '@/data/assessedSsp';
import type { SspRequirements } from '@/data/sspRequirements';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import { catalogControlsPath } from '@/features/shared/controlFilter/catalogControlsPath';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ThreatCatalogEntry } from '@/models/threatCatalog';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import { BarRows, Card, TableButton, TotalBar, type Part, type PartLook } from './parts';
import { computeRiskCoverage, RISK_BUCKETS, RISK_BUCKET_LABEL_KEY, type RiskBucket, type RiskCounts } from './riskCoverage';
import { ThreatTable } from './ThreatTable';

/** Without "unmapped": a system without a control for a threat is no gap, so it is said in words. */
const LOOK: [Exclude<RiskBucket, 'unmapped'>, PartLook][] = [['full', 'done'], ['baseline', 'base'], ['partial', 'partly'], ['uncovered', 'failed']];

export interface ThreatsProps {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  catalogs: StoredArtifact<Catalog>[];
  requirementsOf: (ssp: StoredArtifact<SystemSecurityPlan>) => SspRequirements | undefined;
  failed: FailedControls;
  switcher: ReactNode;
}

export function ThreatsCard({ ssps, catalogs, requirementsOf, failed, switcher }: ThreatsProps) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [threats, setThreats] = useState<ThreatCatalogEntry[] | null>(null);
  // Non-silent failure (ADR-0039): an empty card must say why it is empty.
  const [loadFailed, setLoadFailed] = useState(false);
  const [bySystem, setBySystem] = useState(false);
  const [params, setParams] = useSearchParams();
  const byThreat = params.get('open') === 'threats';
  const showThreats = (open: boolean) =>
    setParams((before) => {
      const next = new URLSearchParams(before);
      if (open) next.set('open', 'threats');
      else next.delete('open');
      return next;
    }, { replace: true });

  useEffect(() => {
    let active = true;
    void loadThreatCatalog()
      .then((loaded) => {
        if (!active) return;
        setThreats(loaded.rows);
        const warning = upstreamWarningMessage(t, loaded);
        if (warning) showToast(warning, 'warning');
      })
      .catch((e: unknown) => {
        if (!active) return;
        setLoadFailed(true);
        showToast(errorMessage(t, e), 'error');
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coverage = useMemo(() => computeRiskCoverage(threats ?? [], catalogs, ssps, requirementsOf, failed), [threats, catalogs, ssps, requirementsOf, failed]);
  const round = (n: number) => Math.round(n * 10) / 10;
  const partsOf = (counts: RiskCounts): Part[] => LOOK.map(([bucket, look]) => ({ look, label: t(RISK_BUCKET_LABEL_KEY[bucket]), value: round(counts[bucket]) }));
  const concerned = (counts: RiskCounts) => LOOK.reduce((n, [bucket]) => n + counts[bucket], 0);
  const unmapped = round(coverage.workspaceAverages.unmapped);

  return (
    <Card
      title={t('dashboard_risk_heading')}
      testId="dashboard-threats"
      info={
        <>
          <p>{t('dashboard_risk_desc')}</p>
          {unmapped > 0 && <p data-testid="dashboard-risk-unmapped">{t('dashboard_risk_unmapped_note', { count: unmapped, total: coverage.byThreat.length })}</p>}
          {coverage.withoutThreats > 0 && <p data-testid="dashboard-risk-without">{t('dashboard_risk_without', { count: coverage.withoutThreats })}</p>}
        </>
      }
      actions={
        <>
          {switcher}
          <TableButton name="dashboard-risk-by-threat" open={byThreat} onToggle={() => { setBySystem(false); showThreats(!byThreat); }} />
          <TableButton name="dashboard-risk-by-ssp" open={bySystem} label={t('dashboard_table_by_system')} onToggle={() => { showThreats(false); setBySystem(!bySystem); }} />
        </>
      }
    >
      {loadFailed && (
        <p data-testid="dashboard-risk-load-error" role="alert" className="dash-error">
          <Icon name="warning" /> {t('dashboard_risk_load_error')}
        </p>
      )}
      {!threats && !loadFailed && <p aria-busy="true">{t('common_loading')}</p>}
      {threats && byThreat && <ThreatTable rows={coverage.byThreat} />}
      {threats && bySystem && !byThreat && (
        <StackableTable compact="named" testId="dashboard-risk-table" columns={[t('dashboard_table_col_ssp'), ...RISK_BUCKETS.map((b) => t(RISK_BUCKET_LABEL_KEY[b])), t('dashboard_table_col_total')]}>
          {coverage.bySsp.map((row) => (
            <StackRow key={row.uuid} data-testid={`dashboard-risk-row-${row.uuid}`}>
              <StackCell label={t('dashboard_table_col_ssp')}>{row.title}</StackCell>
              {RISK_BUCKETS.map((bucket) => (
                <StackCell key={bucket} label={t(RISK_BUCKET_LABEL_KEY[bucket])}>{row.counts[bucket]}</StackCell>
              ))}
              <StackCell label={t('dashboard_table_col_total')}>{row.total}</StackCell>
            </StackRow>
          ))}
        </StackableTable>
      )}
      {threats && !byThreat && !bySystem && (
        <>
          <TotalBar parts={partsOf(coverage.workspaceAverages)} label={t('dashboard_risk_chart_aria')} testId="dashboard-risk-chart" />
          <BarRows
            testId="dashboard-threat-bars"
            shown={6}
            longNames
            rows={coverage.byThreat.flatMap((row) => {
              const all = concerned(row.ssps);
              return all > 0 && row.catalogs[0]
                ? [{ key: row.id, name: `${row.id} ${row.title}`, to: catalogControlsPath(row.catalogs[0].uuid, { threats: [row.id] }), parts: partsOf(row.ssps), value: t('dashboard_threat_done', { part: row.ssps.full, total: all }) }]
                : [];
            })}
          />
        </>
      )}
    </Card>
  );
}
