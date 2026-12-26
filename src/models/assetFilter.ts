/** Search and filters of the asset list (ADR-0106 §4). Pure, O(assets × words). Decision IDs: ADR-0106. */
import type { Asset } from './asset';

export interface AssetFilter {
  /** Every word has to be somewhere in the asset. */
  text: string;
  /** Empty: any. */
  type: string;
  need: string;
  responsible: string;
}
export const NO_ASSET_FILTER: AssetFilter = { text: '', type: '', need: '', responsible: '' };
/** Value for assets that say nothing: no name or level looks like this. */
export const NOBODY = '—';

export interface AssetOption {
  value: string;
  label: string;
  count: number;
}
type TypeName = (id: string) => string;

const given = (value: string | undefined) => value?.trim() || NOBODY;
const textOf = (a: Asset, typeName: TypeName) =>
  [a.assetId, a.name, typeName(a.assetType), a.description, a.informationTypes, a.responsible, a.ipv4Address, a.ipv6Address, a.fqdn].filter(Boolean).join('\n').toLowerCase();

export function filterAssets(assets: readonly Asset[], { text, type, need, responsible }: AssetFilter, typeName: TypeName): Asset[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return assets.filter((a) => {
    if (type && a.assetType !== type) return false;
    if (need && given(a.securitySensitivityLevel) !== need) return false;
    if (responsible && given(a.responsible) !== responsible) return false;
    const all = words.length > 0 ? textOf(a, typeName) : '';
    return words.every((w) => all.includes(w));
  });
}

function options(values: readonly string[], label: (value: string) => string = (v) => v): AssetOption[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, label: label(value), count }))
    .sort((a, b) => Number(a.value === NOBODY) - Number(b.value === NOBODY) || a.label.localeCompare(b.label));
}

/** What there is to choose, with the number of assets. */
export const assetOptions = (assets: readonly Asset[], typeName: TypeName): Record<'type' | 'need' | 'responsible', AssetOption[]> => ({
  type: options(assets.map((a) => a.assetType), typeName),
  need: options(assets.map((a) => given(a.securitySensitivityLevel))),
  responsible: options(assets.map((a) => given(a.responsible))),
});
