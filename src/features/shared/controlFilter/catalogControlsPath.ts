// Where a catalog shows its controls narrowed by BSI's attributes (ADR-0097 §10).
import { withAttributeFilter, type AttributeFilter } from '@/models/controlAttributes';

export function catalogControlsPath(catalogUuid: string, chosen: AttributeFilter['chosen']): string {
  return `/catalogs/${catalogUuid}?${withAttributeFilter(new URLSearchParams({ tab: 'controls' }), { chosen, includeUnassigned: false })}`;
}
