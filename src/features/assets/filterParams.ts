// The filter of the asset list in the address (ADR-0106 §4). `asset` is a link from another page to a single asset (ADR-0031).
import type { AssetFilter } from '@/models/assetFilter';

export const PARAMS: Record<keyof AssetFilter, string> = { text: 'q', type: 'type', need: 'need', responsible: 'responsible' };
const ALL = [...Object.values(PARAMS), 'asset'];

export const isFiltered = (params: URLSearchParams): boolean => ALL.some((name) => params.has(name));
/** The filter was for a list that is gone. `further`: other parameters to take out. */
export function withoutFilter(params: URLSearchParams, ...further: string[]): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const name of [...ALL, ...further]) next.delete(name);
  return next;
}
