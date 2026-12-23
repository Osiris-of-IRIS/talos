/**
 * BSI-style SSP bootstrap (ADR-0026, ADR-0053 §1): a single SSP for the ISMS as a whole, holding
 * every catalog control with no `target_object_categories` tag; plus one SSP per mapped asset,
 * holding every control tagged with the asset's target-object-category or one of its ancestors in
 * the BSI hierarchy. Each of those control sets is also planned as a baseline profile over the
 * catalog — one per category in use (shared by its assets) plus one for the ISMS — and every SSP
 * imports its profile. A set without controls gets neither profile nor SSP (OSCAL does not allow a
 * profile that selects nothing), only a warning. Controls whose tags name categories the loaded
 * hierarchy does not know (e.g. a catalog adopted before a BSI rename) are reported as a warning,
 * never dropped silently (ADR-0039). Withdrawn controls are left out of every set (ADR-0055).
 */
import type { Asset, AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import {
  buildCategoryIndex,
  categoryTitlesInChain,
  hasNoTargetObjectCategory,
  controlMatchesAnyTitle,
  unknownCategoryTitles,
} from '@/data/targetObjectHierarchy';
import { isWithdrawn } from '@/models/controlDiff';
import { logger } from '@/shared/logger';
import {
  ISMS_CORRELATION_KEY,
  assetCorrelationKey,
  categoryCorrelationKey,
} from './bootstrapProvenance';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildIsmsSystemCharacteristics,
  buildControlImplementation,
  resolveAssetCategory,
  uniqueCatalogControls,
  withdrawnControlsWarning,
  type BootstrapProfilePlan,
  type BootstrapSspPlan,
} from './planBuilders';
import type { GenerateResult } from './generateNist';
import { bsiGroups } from './groupPlans';
import { missingInformationTypesWarning, resolveInformationTypes, unionInformationTypes } from './informationTypes';

export interface GenerateBsiParams {
  assets: Asset[];
  assetTypes: AssetType[];
  categoryRows: TargetObjectCategory[];
  catalog: Catalog;
  /** Display name for the ISMS-wide SSP (UI-supplied, translated — ADR-0012). */
  ismsSystemName: string;
  /** Comma-separated information types for assets that have none (ADR-0056). */
  defaultInformationTypes?: string;
}

export function generateBsi(params: GenerateBsiParams): GenerateResult {
  const { assets, assetTypes, categoryRows, catalog, ismsSystemName } = params;
  const catalogTitle = catalog.metadata.title;
  const typeByUuid = new Map(assetTypes.map((t) => [t.uuid, t]));
  const byUuid = buildCategoryIndex(categoryRows);
  const allControls = uniqueCatalogControls(catalog);
  const controls = allControls.filter((c) => !isWithdrawn(c));
  const withdrawnControlIds = allControls.filter(isWithdrawn).map((c) => c.id);
  const warnings: string[] = withdrawnControlsWarning(`Catalog "${catalogTitle}"`, withdrawnControlIds.length);
  const infoTypes = resolveInformationTypes(assets, params.defaultInformationTypes);

  const unknownTitles = unknownCategoryTitles(controls, categoryRows);
  if (unknownTitles.length > 0) {
    warnings.push(
      `Catalog "${catalogTitle}" tags controls with target-object categories that are not in the current BSI hierarchy: ${unknownTitles.join(', ')}. Those controls cannot be matched to any asset. The catalog may be older or newer than the live hierarchy — re-adopt it from the library.`,
    );
    logger.warn(
      'Catalog uses target-object categories unknown to the BSI hierarchy',
      ['ADR-0039', 'ADR-0026'],
      {
        catalog: catalogTitle,
        unknownTitles,
      },
    );
  }

  const profilePlans = new Map<string, BootstrapProfilePlan>();
  const planProfile = (correlationKey: string, label: string, selected: Control[], targetObjects?: string) => {
    if (!profilePlans.has(correlationKey)) {
      profilePlans.set(correlationKey, {
        correlationKey,
        title: `${catalogTitle} — ${label}`,
        catalogUuid: catalog.uuid,
        catalogTitle,
        controlIds: selected.map((c) => c.id),
        assessmentControls: selected,
        withdrawnControlIds,
        ...(targetObjects ? { targetObjects } : {}),
      });
    }
    return { kind: 'generated' as const, correlationKey };
  };

  const plans: BootstrapSspPlan[] = [];
  const ismsControls = controls.filter(hasNoTargetObjectCategory);
  if (ismsControls.length === 0) {
    warnings.push(
      `Catalog "${catalogTitle}" has no control without a target-object category; no ${ismsSystemName} SSP was generated.`,
    );
  } else {
    plans.push({
      correlationKey: ISMS_CORRELATION_KEY,
      baseline: planProfile(ISMS_CORRELATION_KEY, ismsSystemName, ismsControls),
      systemCharacteristics: buildIsmsSystemCharacteristics(ismsSystemName, ISMS_CORRELATION_KEY, unionInformationTypes([...infoTypes.byAssetId.values()])),
      controlImplementation: buildControlImplementation(
        `Bootstrapped from catalog "${catalogTitle}" (BSI-style, ISMS-wide).`,
        ismsControls,
      ),
      withdrawnControlIds,
    });
  }

  // Controls per category, computed once per category rather than per asset: the ancestor chain is
  // resolved once and controlMatchesAnyTitle checks against that precomputed set.
  const controlsByCategory = new Map<string, Control[]>();
  for (const asset of assets) {
    const resolved = resolveAssetCategory(asset, typeByUuid, byUuid);
    if (!resolved.ok) {
      warnings.push(resolved.warning);
      continue;
    }
    const category = resolved.category;
    let matching = controlsByCategory.get(category.uuid);
    if (!matching) {
      const eligibleTitles = new Set(categoryTitlesInChain(category.uuid, byUuid));
      matching = controls.filter((c) => controlMatchesAnyTitle(c, eligibleTitles));
      controlsByCategory.set(category.uuid, matching);
    }
    if (matching.length === 0) {
      warnings.push(
        `Asset "${asset.assetId}" (${asset.name}): catalog "${catalogTitle}" has no control for its target-object category "${category.title}" or its parents; skipped.`,
      );
      continue;
    }
    const correlationKey = assetCorrelationKey(asset.assetId);
    plans.push({
      correlationKey,
      baseline: planProfile(categoryCorrelationKey(category.uuid), category.title, matching, category.title),
      systemCharacteristics: buildAssetSystemCharacteristics(asset, correlationKey, infoTypes.byAssetId.get(asset.assetId)),
      controlImplementation: buildControlImplementation(
        `Bootstrapped from catalog "${catalogTitle}" (BSI-style).`,
        matching,
      ),
      withdrawnControlIds,
      groups: bsiGroups(resolved.type, category, byUuid),
      inventoryItems: [buildAssetInventoryItem(asset, typeByUuid.get(asset.assetType))],
    });
  }

  // Only assets that got an SSP: a skipped asset has its own warning already.
  const planned = new Set(plans.map((p) => p.correlationKey));
  const missing = infoTypes.missing.filter((id) => planned.has(assetCorrelationKey(id)));
  // The ISMS SSP holds the union: empty only when no asset in scope has any information type.
  if (planned.has(ISMS_CORRELATION_KEY) && unionInformationTypes([...infoTypes.byAssetId.values()]).length === 0) {
    missing.unshift(ismsSystemName);
  }
  warnings.push(...missingInformationTypesWarning(missing));
  return { plans, profiles: [...profilePlans.values()], warnings };
}
