// Dashboard tile "Threats addressed" (once "Risk Coverage"): how far the elementary threats are covered, on average per SSP, by SSP and by threat.
// Decision IDs: ADR-0035, ADR-0034, ADR-0039, ADR-0079, ADR-0098.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { StoredArtifact } from '@/data/db';
import type { FailedControls } from '@/data/assessedSsp';
import type { SspRequirements } from '@/data/sspRequirements';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ThreatCatalogEntry } from '@/models/threatCatalog';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { errorMessage } from '@/shared/messages';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import { Icon } from '@/shared/icon/Icon';
import { TOOLTIP_STYLE } from './chartStyle';
import { ThreatTable } from './ThreatTable';
import { computeRiskCoverage, RISK_BUCKETS, RISK_BUCKET_LABEL_KEY, type RiskBucket } from './riskCoverage';

// Distinct from Control Coverage's palette on purpose (ADR-0035): uncovered is the one true
// "risk exists, nothing addresses it" alarm signal (error/red); unmapped is a data/tooling gap
// ("can't assess this"), not itself a security failure, so it stays neutral muted rather than
// competing with uncovered for the same alarm color.
const RISK_BUCKET_COLOR: Record<RiskBucket, string> = {
  full: 'var(--color-ok)',
  baseline: 'var(--color-catalog)',
  partial: 'var(--color-warning)',
  uncovered: 'var(--color-error)',
  unmapped: 'var(--color-text-muted)',
};

/** Custom Pie label (Recharts' default `label` renderer needs an explicit fill to stay readable
 * in the dark theme, and explicit positioning to keep the value clear of the slice itself —
 * standard "labelled pie slice" geometry: place the text just outside outerRadius, along the
 * slice's midpoint angle. */
function renderPieValueLabel(props: {
  cx?: number;
  cy?: number;
  midAngle?: number;
  outerRadius?: number;
  value?: number;
}) {
  const cx = props.cx ?? 0;
  const cy = props.cy ?? 0;
  const midAngle = props.midAngle ?? 0;
  const outerRadius = props.outerRadius ?? 0;
  const value = props.value ?? 0;
  const RADIAN = Math.PI / 180;
  const radius = outerRadius + 18;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      fill="var(--color-text)"
      textAnchor={x > cx ? 'start' : 'end'}
      dominantBaseline="central"
    >
      {value}
    </text>
  );
}

interface Props {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  catalogs: StoredArtifact<Catalog>[];
  requirementsOf: (ssp: StoredArtifact<SystemSecurityPlan>) => SspRequirements | undefined;
  failed: FailedControls;
}

export function RiskCoverageTile({ ssps, catalogs, requirementsOf, failed }: Props) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [threats, setThreats] = useState<ThreatCatalogEntry[]>([]);
  // Non-silent failure (ADR-0039): an empty Risk chart must say *why* it is empty.
  const [loadFailed, setLoadFailed] = useState(false);
  const [open, setOpen] = useState(false);
  // In the address, so that the way back from a catalog leads to the open table.
  const [params, setParams] = useSearchParams();
  const threatsOpen = params.get('open') === 'threats';
  const toggleThreats = () => {
    const next = new URLSearchParams(params);
    if (threatsOpen) next.delete('open');
    else next.set('open', 'threats');
    setParams(next, { replace: true });
  };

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

  const coverage = useMemo(() => computeRiskCoverage(threats, catalogs, ssps, requirementsOf, failed), [threats, catalogs, ssps, requirementsOf, failed]);
  const average = (bucket: RiskBucket) => Math.round(coverage.workspaceAverages[bucket] * 10) / 10;
  // Most systems have no control for most threats: in the pie that would hide the rest, so it is said in words.
  const concerned = RISK_BUCKETS.filter((bucket) => bucket !== 'unmapped');
  const inPie = concerned.some((bucket) => average(bucket) > 0) ? concerned : RISK_BUCKETS;
  const chartData = inPie.map((bucket) => ({ bucket, label: t(RISK_BUCKET_LABEL_KEY[bucket]), value: average(bucket) }));

  return (
    <section>
      <h2>{t('dashboard_risk_heading')}</h2>
      <p>{t('dashboard_risk_desc')}</p>

      {loadFailed && (
        <p
          data-testid="dashboard-risk-load-error"
          role="alert"
          style={{ color: 'var(--color-error)' }}
        >
          <Icon name="warning" /> {t('dashboard_risk_load_error')}
        </p>
      )}

      {ssps.length === 0 && (
        <p data-testid="dashboard-risk-empty-state"><Icon name="empty" /> {t('ssp_empty')}</p>
      )}

      {ssps.length > 0 && (
        <>
          <h3>{t('dashboard_risk_totals_heading')}</h3>
          {inPie === concerned && average('unmapped') > 0 && (
            <p data-testid="dashboard-risk-unmapped">
              <small>{t('dashboard_risk_unmapped_note', { count: average('unmapped'), total: threats.length })}</small>
            </p>
          )}
          {coverage.withoutThreats > 0 && (
            <p data-testid="dashboard-risk-without">
              <small>{t('dashboard_risk_without', { count: coverage.withoutThreats })}</small>
            </p>
          )}
          <div
            role="img"
            aria-label={t('dashboard_risk_chart_aria')}
            style={{ width: '100%', height: 300 }}
            data-testid="dashboard-risk-chart"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={240} minHeight={260}>
              <PieChart margin={{ top: 20, bottom: 20, left: 40, right: 40 }}>
                <Tooltip {...TOOLTIP_STYLE} />
                <Legend />
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="label"
                  outerRadius="60%"
                  label={renderPieValueLabel}
                  labelLine
                  isAnimationActive={false}
                >
                  {chartData.map((d) => (
                    <Cell key={d.bucket} fill={RISK_BUCKET_COLOR[d.bucket]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>

          <CollapsibleSection
            testId="dashboard-risk-by-ssp"
            isOpen={open}
            onToggle={() => setOpen((o) => !o)}
            summary={t('dashboard_risk_by_ssp_heading')}
          >
            <StackableTable
              compact="named"
              testId="dashboard-risk-table"
              columns={[t('dashboard_table_col_ssp'), ...RISK_BUCKETS.map((b) => t(RISK_BUCKET_LABEL_KEY[b])), t('dashboard_table_col_total')]}
            >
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
          </CollapsibleSection>

          {coverage.byThreat.length > 0 && (
            <CollapsibleSection
              testId="dashboard-risk-by-threat"
              isOpen={threatsOpen}
              onToggle={toggleThreats}
              summary={t('dashboard_threat_heading')}
            >
              <ThreatTable rows={coverage.byThreat} />
            </CollapsibleSection>
          )}
        </>
      )}
    </section>
  );
}
