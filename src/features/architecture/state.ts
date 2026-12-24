/** What a tile says about the state of an asset, in one of three views (ADR-0091). Pure. Decision IDs: ADR-0091, ADR-0076. */
import type { AssetKind } from '@/data/assetKinds';
import type { IconName } from '@/shared/icon/Icon';
import { percentOf } from '@/shared/ring/geometry';
import type { PlaceState } from './model';

export const VIEWS = ['implementation', 'assessment', 'open'] as const;
export type View = (typeof VIEWS)[number];

type Numbers = Pick<PlaceState, 'implemented' | 'total' | 'assessed' | 'required' | 'open' | 'overdue'>;

/** The share that is done, or null where there is nothing to do. */
export function shareOf(view: View, s: Numbers): number | null {
  return view === 'assessment' ? percentOf(s.assessed, s.required) : percentOf(s.implemented, s.total);
}

/** How an asset stands out while something is chosen or searched for. */
export type Light = 'chosen' | 'dependent' | 'connected' | 'found' | 'dim' | 'plain';

export const KIND_ICON: Record<AssetKind, IconName> = {
  site: 'room',
  system: 'assets',
  application: 'application',
  network: 'network',
  people: 'people',
  service: 'service',
  information: 'information',
  other: 'tag',
};
