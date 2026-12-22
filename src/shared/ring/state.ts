/** The state of a segment of the ring, and how it is said in words. Decision IDs: ADR-0076. */
import type { I18nContextValue } from '@/shared/i18n';
import { percentOf } from './geometry';

export interface RingState {
  implemented: number;
  partly: number;
  total: number;
  open: number;
  /** Among the open ones. */
  overdue: number;
  /** Failed controls that nobody plans to fix. */
  unplanned: number;
}
export interface RingSegment extends RingState {
  id: string;
  title: string;
  /** Said and shown after the title, e.g. how many SSPs it stands for. */
  note?: string;
  /** Where a click leads. */
  to?: string;
}

type Translate = I18nContextValue['t'];
export const shareText = (percent: number | null) => (percent === null ? '—' : `${percent} %`);

/** "71 % · 4 open, 1 overdue": what the colours say, in words. */
export function shortState(s: RingState, t: Translate): string {
  const items = [s.open > 0 && `${s.open} ${t('ring_open')}`, s.overdue > 0 && `${s.overdue} ${t('ring_overdue')}`].filter(Boolean);
  return [shareText(percentOf(s.implemented, s.total)), items.join(', ')].filter(Boolean).join(' · ');
}

export function spokenState(s: RingSegment, t: Translate): string {
  const percent = percentOf(s.implemented, s.total);
  const implemented = percent === null ? t('ring_no_controls') : t('list_share_implemented', { percent });
  const name = s.note ? `${s.title} (${s.note})` : s.title;
  return `${name}: ${t('ring_state', { implemented, open: s.open, overdue: s.overdue })}${s.unplanned > 0 ? `, ${t('ring_unplanned')}` : ''}`;
}
