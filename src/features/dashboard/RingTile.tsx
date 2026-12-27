// Dashboard section "At a glance" (ADR-0076): the ring of all SSPs or SSP groups with four figures, and its PNG export.
// The opened group is in the address. Decision IDs: ADR-0076, ADR-0037, ADR-0115.
import { useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react';
import { Link, useNavigationType, useSearchParams } from 'react-router-dom';
import { downloadBlob } from '@/data/fileIo';
import type { StoredArtifact } from '@/data/db';
import { ancestorGroups } from '@/data/sspGroupHierarchy';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { PngExportMenu, type PngBackground } from '@/shared/PngExportMenu';
import { AstrolabeRing } from '@/shared/ring/AstrolabeRing';
import { ringToPng } from '@/shared/ring/exportPng';
import { RingMark } from '@/shared/ring/parts';
import { RingFigures } from '@/shared/ring/RingFigures';
import { useToast } from '@/shared/toast';
import type { AssessmentState } from './assessmentState';
import type { ControlCoverageSummary } from './controlCoverage';
import { Card } from './parts';
import { ringView, sspPostures, UNGROUPED } from './posture';
import { ringNumbers } from './ringNumbers';
import { RingList, ringSegments, sspCount } from './ringSegments';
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

  const drawn = ringSegments(segments, t);
  const numbers = ringNumbers(figures, t);

  // Another group is another ring: without help a keyboard would start again at the top of the page (ADR-0076 §6).
  const byKeyboard = useRef(false);
  const focused = useRef<Element | null>(null);
  const before = useRef(scope?.id);
  const byHistory = useNavigationType() === 'POP';
  const noteKeyboard = (event: MouseEvent) => {
    // A click without a count comes from the keyboard or a screen reader. A new tab leaves this ring as it is.
    if (!(event.target as Element).closest('a') || event.detail > 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    byKeyboard.current = true;
  };
  useLayoutEffect(() => {
    const left = before.current;
    // "Back" and "forward" are no clicks: they take the focus only if it went with the old ring.
    const lost = byHistory && focused.current?.isConnected === false;
    const move = left !== scope?.id && (byKeyboard.current || lost);
    before.current = scope?.id;
    byKeyboard.current = false;
    focused.current = null;
    if (!move) return;
    const from = left ? [left, ...ancestorGroups(left, groups)] : [];
    const links = [...(ring.current?.querySelectorAll<SVGAElement>('a[data-segment]') ?? [])];
    (links.find((l) => from.includes(l.dataset.segment!)) ?? links[0])?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another ring is shown
  }, [scope?.id]);

  const exportPng = async (background: PngBackground) => {
    const start = performance.now();
    try {
      const blob = await ringToPng(ring.current!, background, numbers.map(({ value, label }) => ({ value, label })));
      downloadBlob(blob, `dashboard-${new Date().toISOString().slice(0, 10)}.png`);
      logger.info('Dashboard ring exported', ['ADR-0076'], { background, bytes: blob.size, durationMs: Math.round(performance.now() - start) });
    } catch (error) {
      logger.error('Dashboard ring could not be exported', ['ADR-0076'], { background, error: String(error) });
      showToast(t('png_export_failed'), 'error');
    }
  };

  return (
    <Card title={t('dashboard_ring_heading')} testId="dashboard-ring" info={<p>{t(segments.some((s) => s.kind === 'group') ? 'dashboard_ring_desc_groups' : 'dashboard_ring_desc')}</p>} actions={<PngExportMenu name="ring" onExport={exportPng} />}>
      <div className="ring-frame" onClick={noteKeyboard} onFocus={(e) => (focused.current = e.target)} onBlur={() => (focused.current = null)}>
        {scope && (
          <p data-testid="ring-scope" className="ring-scope">
            <Link to="/dashboard" data-testid="ring-all">
              ← {t('dashboard_ring_all')}
            </Link>{' '}
            · <strong>{scope.id === UNGROUPED ? t('dashboard_ring_ungrouped') : scope.title}</strong> ({sspCount(figures.ssps, t)})
          </p>
        )}
      <div className="ring-tile">
        {/* Another group is another picture: it fills again. */}
        <AstrolabeRing key={scope?.id ?? ''} ref={ring} segments={drawn} overall={figures} label={t('dashboard_ring_aria', { count: drawn.length })} />
        <RingFigures numbers={numbers} />
      </div>
      <RingList segments={drawn} />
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
      </div>
    </Card>
  );
}
