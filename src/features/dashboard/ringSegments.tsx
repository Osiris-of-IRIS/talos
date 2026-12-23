// The segments of the ring with their names and links, for dashboard and homepage. Decision IDs: ADR-0076, ADR-0081.
import { Link } from 'react-router-dom';
import { useI18n, type I18nContextValue } from '@/shared/i18n';
import { shortState, type RingSegment } from '@/shared/ring/state';
import { UNGROUPED, type PostureSegment } from './posture';

type Translate = I18nContextValue['t'];

export const sspCount = (n: number, t: Translate) => (n === 1 ? t('dashboard_ring_one_ssp') : t('dashboard_ring_ssps', { count: n }));

export function ringSegments(segments: readonly PostureSegment[], t: Translate): RingSegment[] {
  return segments.map((s) => {
    if (s.kind === 'ssp') return { ...s, to: `/ssps/${s.id}` };
    if (s.kind === 'others') return { ...s, title: t('dashboard_ring_others', { count: s.ssps }) };
    return {
      ...s,
      title: s.id === UNGROUPED ? t('dashboard_ring_ungrouped') : s.title,
      note: sspCount(s.ssps, t),
      ...(s.opens ? { to: `/dashboard?group=${encodeURIComponent(s.id)}` } : {}),
    };
  });
}

/** Stands in for the names where there is no room beside the ring. */
export function RingList({ segments }: { segments: readonly RingSegment[] }) {
  const { t } = useI18n();
  return (
    <ul className="ring-list" data-testid="ring-list">
      {segments.map((s) => (
        <li key={s.id}>
          {s.to ? <Link to={s.to}>{s.title}</Link> : s.title}
          <span>{shortState(s, t)}</span>
        </li>
      ))}
    </ul>
  );
}
