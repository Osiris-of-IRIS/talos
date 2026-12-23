// How the systems stand: the ring of the dashboard with its four figures, the next step and the last documents.
// Loaded after the page itself. Decision IDs: ADR-0081, ADR-0076.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { WorkspaceSize } from '@/data/workspaceCounts';
import { ringView, sspPostures } from '@/features/dashboard/posture';
import { ringNumbers } from '@/features/dashboard/ringNumbers';
import { RingList, ringSegments } from '@/features/dashboard/ringSegments';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import '@/features/dashboard/ringTile.css';
import { useI18n } from '@/shared/i18n';
import { AstrolabeRing } from '@/shared/ring/AstrolabeRing';
import { RingFigures } from '@/shared/ring/RingFigures';
import { NextStepCard } from './NextStepCard';
import { RecentDocuments } from './RecentDocuments';

/** A figure leads to where its number comes from. */
const PLACES: Record<string, string> = { implemented: '/ssps', assessed: '/assessment-results', open: '/poams', overdue: '/poams' };

export function HomeState({ size, refreshKey }: { size: WorkspaceSize; refreshKey: number }) {
  const { t } = useI18n();
  const { ready, ssps, groups, coverage, assessment } = useDashboardData({ refreshKey });
  const view = useMemo(() => (ready ? ringView(sspPostures(ssps, coverage, assessment), groups) : null), [ready, ssps, coverage, assessment, groups]);
  if (!view) return <div className="home-state-loading" aria-busy="true" />;
  const segments = ringSegments(view.segments, t);
  return (
    <>
      <section className="home-state ring-frame" aria-labelledby="home-state-title">
        <div className="home-state-head">
          <h2 id="home-state-title">{t('home_state_title')}</h2>
          <Link to="/dashboard">{t('home_state_dashboard')} →</Link>
        </div>
        <div className="ring-tile">
          <AstrolabeRing segments={segments} overall={view.figures} label={t('dashboard_ring_aria', { count: segments.length })} guard={false} />
          <RingFigures numbers={ringNumbers(view.figures, t).map((n) => ({ ...n, to: PLACES[n.id] }))} />
        </div>
        <RingList segments={segments} />
      </section>
      <NextStepCard size={size} figures={view.figures} />
      <RecentDocuments refreshKey={refreshKey} />
    </>
  );
}
