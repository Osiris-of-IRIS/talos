/**
 * The controls against the chosen threats that an SSP does not have at all, which its own list cannot show.
 * They are no gap by themselves: those its baseline asks for are named as missing (ADR-0098 §1). Decision IDs: ADR-0097 §10a, ADR-0035, ADR-0021. Pure.
 */
import { controlIdKeys, normalizeControlIdKey, uniqueCatalogControlEntries, type CatalogIndex } from '@/data/catalogResolution';
import { filterByAttributes, type AttributeFilter } from '@/models/controlAttributes';
import { isWithdrawn } from '@/models/controlDiff';

export interface ControlsOutside {
  /** Each control once, however many catalogs have it. */
  count: number;
  catalogs: { uuid: string; title: string }[];
}

/** O(controls of all catalogs); empty unless a threat is chosen. */
export function controlsOutside(sspControlIds: readonly string[], index: CatalogIndex, { chosen }: AttributeFilter): ControlsOutside {
  if (!chosen.threats?.length) return { count: 0, catalogs: [] };
  const own = new Set(sspControlIds.map(normalizeControlIdKey));
  const found = new Set<string>();
  const catalogs = index.catalogs.filter(({ controlsById }) => {
    const { shown } = filterByAttributes(uniqueCatalogControlEntries(controlsById), { chosen, includeUnassigned: false });
    const outside = shown.filter(([, control]) => !isWithdrawn(control) && !controlIdKeys(control).some((key) => own.has(key)));
    for (const [id] of outside) found.add(id);
    return outside.length > 0;
  });
  return { count: found.size, catalogs: catalogs.map(({ uuid, title }) => ({ uuid, title })) };
}
