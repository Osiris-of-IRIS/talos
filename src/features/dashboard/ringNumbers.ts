// The four figures of the ring in words, for the dashboard and for the page of an SSP. Decision IDs: ADR-0076, ADR-0078.
import type { I18nContextValue } from '@/shared/i18n';
import { percentOf } from '@/shared/ring/geometry';
import type { RingNumber } from '@/shared/ring/RingFigures';
import { shareText } from '@/shared/ring/state';
import type { SspPosture } from './posture';

type Figures = Pick<SspPosture, 'implemented' | 'total' | 'assessed' | 'required' | 'open' | 'overdue'>;

/** `figures`: null while they are loaded; they are "…" then, never 0. */
export function ringNumbers(figures: Figures | null, t: I18nContextValue['t']): RingNumber[] {
  const share = (id: 'implemented' | 'assessed', part = 0, total = 0): RingNumber => ({
    id,
    label: t(`ring_${id}`),
    value: figures ? shareText(percentOf(part, total)) : '…',
    detail: figures ? t('dashboard_ring_of_controls', { part, total }) : '',
  });
  const count = (id: 'open' | 'overdue', detail: string): RingNumber => ({
    id,
    label: t(`ring_${id}`),
    value: figures ? String(figures[id]) : '…',
    detail: figures ? t(detail) : '',
  });
  return [
    share('implemented', figures?.implemented, figures?.total),
    share('assessed', figures?.assessed, figures?.required),
    count('open', 'dashboard_ring_poam_items'),
    { ...count('overdue', 'dashboard_ring_past_due'), alarm: (figures?.overdue ?? 0) > 0 },
  ];
}
