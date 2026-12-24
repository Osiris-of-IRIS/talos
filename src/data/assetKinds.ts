/**
 * What an asset is — a place, a system, an application … — by the root of its BSI target-object category (ADR-0091). The roots are
 * bundled, so the drawing needs no network; a category BSI adds later counts as `other` until the file is generated again.
 * Decision IDs: ADR-0091, ADR-0026.
 */
import type { Asset, AssetType } from '@/models/asset';
import roots from './assetKinds.json';

export const ASSET_KINDS = ['site', 'system', 'application', 'network', 'people', 'service', 'information', 'other'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const KIND_BY_CATEGORY = roots as Record<string, AssetKind>;

export function kindResolver(types: readonly AssetType[]): (asset: Asset) => AssetKind {
  const byType = new Map(types.map((t) => [t.uuid, KIND_BY_CATEGORY[t.targetObjectCategoryUuid ?? ''] ?? 'other']));
  return (asset) => byType.get(asset.assetType) ?? 'other';
}
