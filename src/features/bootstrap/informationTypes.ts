/**
 * Information types of bootstrapped SSPs (ADR-0056, PO 2026-12-20). OSCAL requires at least one
 * information type per SSP (`system-information/information-types`, minItems 1), and only a
 * compliant SSP can be assessed (ADR-0040 §6), so the bootstrap fills them where it can:
 *  1. the asset's own `information-types` cell, a comma-separated list;
 *  2. else the union of the types of every asset at the same physical location — a room holds the
 *     information of the systems in it (BSI's Maximumprinzip, as in the Community Institute Auckland example). Only
 *     assets with their own types count, so the rule never chains;
 *  3. else the default the user entered in the assistant (also a comma-separated list);
 *  4. else nothing — reported, and the SSP stays non-compliant until a human adds one.
 * The ISMS-wide SSP gets the union over every asset in scope (`unionInformationTypes`).
 * Pure. Decision IDs: ADR-0056, ADR-0026, ADR-0040.
 */
import type { AppMessage } from '@/models/appMessage';
import { parseCommaList } from '@/data/commaList';
import type { Asset } from '@/models/asset';
import { nameUuid } from '@/models/nameUuid';
import type { SystemCharacteristics } from '@/models/ssp';

export type InformationTypeSource = 'own' | 'location' | 'default' | 'none';

export interface InformationTypeResolution {
  byAssetId: Map<string, string[]>;
  sourceByAssetId: Map<string, InformationTypeSource>;
  /** Asset ids that ended up without any information type, in input order. */
  missing: string[];
}

/** A comma-separated cell as a list: trimmed, without empty entries or duplicates, order kept. */
export function parseInformationTypes(text: string | undefined): string[] {
  return [...new Set(parseCommaList(text ?? ''))];
}

/** Locations compare case-insensitively, ignoring commas and repeated spaces ("Serverraum, BG" = "serverraum bg"). */
export function normalizeLocation(location: string | undefined): string {
  return (location ?? '')
    .replace(/[\s,]+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Distinct types across lists, sorted (German collation) so generated SSPs are stable across runs. */
export function unionInformationTypes(lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Apply the rules above to every asset; O(n) with a location index. */
export function resolveInformationTypes(
  assets: readonly Asset[],
  defaultInformationTypes?: string,
): InformationTypeResolution {
  const byLocation = new Map<string, string[][]>();
  for (const a of assets) {
    const own = parseInformationTypes(a.informationTypes);
    const loc = normalizeLocation(a.physicalLocation);
    if (own.length > 0 && loc) byLocation.set(loc, [...(byLocation.get(loc) ?? []), own]);
  }
  const fallback = parseInformationTypes(defaultInformationTypes);
  const byAssetId = new Map<string, string[]>();
  const sourceByAssetId = new Map<string, InformationTypeSource>();
  const missing: string[] = [];
  for (const a of assets) {
    const own = parseInformationTypes(a.informationTypes);
    const atLocation = unionInformationTypes(
      byLocation.get(normalizeLocation(a.physicalLocation)) ?? [],
    );
    const [types, source]: [string[], InformationTypeSource] =
      own.length > 0
        ? [own, 'own']
        : normalizeLocation(a.physicalLocation) && atLocation.length > 0
          ? [atLocation, 'location']
          : fallback.length > 0
            ? [fallback, 'default']
            : [[], 'none'];
    byAssetId.set(a.assetId, types);
    sourceByAssetId.set(a.assetId, source);
    if (types.length === 0) missing.push(a.assetId);
  }
  return { byAssetId, sourceByAssetId, missing };
}

const sameName = (name: string) => name.normalize('NFC').trim().toLowerCase();

/**
 * Splits information types into those of the shared SSP and those that have an asset of their own (ADR-0108 §6): one with the name of the
 * asset, or that the asset itself lists.
 */
export function withoutOwnAssets(types: readonly string[], dataAssets: readonly Asset[]): { shared: string[]; elsewhere: string[] } {
  const own = new Set(dataAssets.flatMap((a) => [a.name, ...parseInformationTypes(a.informationTypes)]).map(sameName));
  return { shared: types.filter((name) => !own.has(sameName(name))), elsewhere: types.filter((name) => own.has(sameName(name))) };
}

/** Gives every information type the uuid of its name: the same one in every SSP, as OSCAL asks for (ADR-0108 §7). */
export async function withInformationTypeUuids(sc: SystemCharacteristics): Promise<SystemCharacteristics> {
  const informationTypes = await Promise.all(sc.systemInformation.informationTypes.map(async (type) => ({ uuid: await nameUuid(`talos-information-type:${type.title}`), ...type })));
  return { ...sc, systemInformation: { ...sc.systemInformation, informationTypes } };
}

/** The bootstrap warning for assets left without information types, or none. */
export function missingInformationTypesWarning(missing: readonly string[]): AppMessage[] {
  if (missing.length === 0) return [];
  return [{ code: 'bootstrap-no-information-types', params: { count: missing.length, ids: missing.join(', ') } }];
}
