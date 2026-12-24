// Where a catalog or an SSP shows its controls narrowed by BSI's attributes (ADR-0097 §10, §10a).
import { withAttributeFilter, type AttributeFilter } from '@/models/controlAttributes';

const path = (page: string, tab: string, chosen: AttributeFilter['chosen']) =>
  `${page}?${withAttributeFilter(new URLSearchParams({ tab }), { chosen, includeUnassigned: false })}`;

export const catalogControlsPath = (uuid: string, chosen: AttributeFilter['chosen']): string => path(`/catalogs/${uuid}`, 'controls', chosen);
export const sspControlsPath = (uuid: string, chosen: AttributeFilter['chosen']): string => path(`/ssps/${uuid}`, 'control-implementation', chosen);
