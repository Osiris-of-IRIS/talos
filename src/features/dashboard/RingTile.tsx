// Dashboard section "At a glance" (ADR-0076): the ring of all SSPs or SSP groups with four figures, and its PNG export.
// The opened group is in the address. Decision IDs: ADR-0076, ADR-0037.
import { useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadBlob } from '@/data/fileIo';
import type { StoredArtifact } from '@/data/db';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { PngExportMenu, type PngBackground } from '@/shared/PngExportMenu';
import { AstrolabeRing, RingMark } from '@/shared/ring/AstrolabeRing';
import { ringToPng } from '@/shared/ring/exportPng';
import { percentOf } from '@/shared/ring/geometry';
import { shareText, shortState, type RingSegment } from '@/shared/ring/state';
import { useToast } from '@/shared/toast';
import type { AssessmentState } from './assessmentState';
import type { ControlCoverageSummary } from './controlCoverage';
import { ringView, sspPostures, UNGROUPED } from './posture';
import './ringTile.css';

interface Props {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  groups: SspGroup[];
  coverage: ControlCoverageSummary;
  assessment: AssessmentState;
}

export function RingTile({ ssps, groups, coverage, assessment }: Props) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [search] = useSearchParams();
  const ring = useRef<SVGSVGElement>(null);
  const group = search.get('group');
  const postures = useMemo(() => sspPostures(ssps, coverage, assessment), [ssps, coverage, assessment]);
  const { scope, segments, figures } = useMemo(() => ringView(postures, groups, group), [postures, groups, group]);

  const sspCount = (n: number) => (n === 1 ? t('dashboard_ring_one_ssp') : t('dashboard_ring_ssps', { count: n }));
  const drawn = segments.map((s): RingSegment => {
    if (s.kind === 'ssp') return { ...s, to: `/ssps/${s.id}` };
    if (s.kind === 'others') return { ...s, title: t('dashboard_ring_others', { count: s.ssps }) };
    return {
      ...s,
      title: s.id === UNGROUPED ? t('dashboard_ring_ungrouped') : s.title,
      note: sspCount(s.ssps),
      ...(s.opens ? { to: `/dashboard?group=${encodeURIComponent(s.id)}` } : {}),
    };
  });
  const ofControls = (part: number, total: number) => t('dashboard_ring_of_controls', { part, total });
  const numbers = [
    { id: 'implemented', value: shareText(percentOf(figures.implemented, figures.total)), detail: ofControls(figures.implemented, figures.total) },
    { id: 'assessed', value: shareText(percentOf(figures.assessed, figures.required)), detail: ofControls(figures.assessed, figures.required) },
    { id: 'open', value: String(figures.open), detail: t('dashboard_ring_poam_items') },
    { id: 'overdue', value: String(figures.overdue), detail: t('dashboard_ring_past_due') },
  ];

  const exportPng = async (background: PngBackground) => {
    const start = performance.now();
    try {
      const blob = await ringToPng(ring.current!, background, numbers.map(({ id, value }) => ({ value, label: t(`ring_${id}`) })));
      downloadBlob(blob, `dashboard-${new Date().toISOString().slice(0, 10)}.png`);
      logger.info('Dashboard ring exported', ['ADR-0076'], { background, bytes: blob.size, durationMs: Math.round(performance.now() - start) });
    } catch (error) {
      logger.error('Dashboard ring could not be exported', ['ADR-0076'], { background, error: String(error) });
      showToast(t('png_export_failed'), 'error');
    }
  };

  return (
    <section className="ring-frame" data-testid="dashboard-ring">
      <h2>{t('dashboard_ring_heading')}</h2>
      <p>{t(segments.some((s) => s.kind === 'group') ? 'dashboard_ring_desc_groups' : 'dashboard_ring_desc')}</p>
      <div className="ring-bar">
        {scope && (
          <p data-testid="ring-scope">
            <Link to="/dashboard" data-testid="ring-all">
              ← {t('dashboard_ring_all')}
            </Link>{' '}
            · <strong>{scope.id === UNGROUPED ? t('dashboard_ring_ungrouped') : scope.title}</strong> ({sspCount(figures.ssps)})
          </p>
        )}
        <PngExportMenu name="ring" onExport={exportPng} />
      </div>
      <div className="ring-tile">
        {/* Another group is another picture: it fills again. */}
        <AstrolabeRing key={scope?.id ?? ''} ref={ring} segments={drawn} overall={figures} label={t('dashboard_ring_aria', { count: drawn.length })} />
        <dl className="ring-figures">
          {numbers.map(({ id, value, detail }) => (
            <div key={id} data-figure={id} data-alarm={id === 'overdue' && figures.overdue > 0}>
              <dt>{t(`ring_${id}`)}</dt>
              <dd data-testid={`ring-figure-${id}`}>
                <strong>{value}</strong> <small>{detail}</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <ul className="ring-list" data-testid="ring-list">
        {drawn.map((s) => (
          <li key={s.id}>
            {s.to ? <Link to={s.to}>{s.title}</Link> : s.title}
            <span>{shortState(s, t)}</span>
          </li>
        ))}
      </ul>
      <ul className="ring-legend" data-testid="ring-legend">
        <li>
          <span className="ring-swatch" /> {t('ring_implemented')}
        </li>
        <li>
          <span className="ring-swatch" data-partly /> {t('ring_partly')}
        </li>
        {(['open', 'overdue', 'unplanned'] as const).map((kind) => (
          <li key={kind}>
            <svg viewBox="-8 -8 16 16" aria-hidden="true">
              <RingMark mark={{ kind, count: 1 }} />
            </svg>{' '}
            {t(kind === 'unplanned' ? 'ring_unplanned' : `ring_mark_${kind}`)}
          </li>
        ))}
      </ul>
    </section>
  );
}
