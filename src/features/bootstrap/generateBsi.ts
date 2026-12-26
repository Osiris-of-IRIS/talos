/**
 * BSI-style SSP bootstrap (ADR-0026, ADR-0053 §1): a single SSP for the ISMS as a whole, holding
 * every catalog control with no `target_object_categories` tag; plus one SSP per mapped asset,
 * holding every control tagged with the asset's target-object-category or one of its ancestors in
 * the BSI hierarchy. Each of those control sets is also planned as a baseline profile over the
 * catalog — one per category in use (shared by its assets) plus one for the ISMS — and every SSP
 * imports its profile. A set without controls gets neither profile nor SSP (OSCAL does not allow a
 * profile that selects nothing), only a warning. Controls whose tags name categories the loaded
 * hierarchy does not know (e.g. a catalog adopted before a BSI rename) are reported as a warning,
 * never dropped silently (ADR-0039). Information is a target object of BSI: one more SSP stands for all information types (ADR-0108).
 * Withdrawn controls are left out of every set (ADR-0055).
 */
import type { Asset, AssetType } from '@/models/asset';
import { DATA_CATEGORY, INFORMATION_CATEGORY, type TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import {
  ancestorChain,
  buildCategoryIndex,
  categoryTitlesInChain,
  hasNoTargetObjectCategory,
  controlMatchesAnyTitle,
  normalizeCategoryTitle,
  uncoveredCategories,
  unknownCategoryTitles,
} from '@/data/targetObjectHierarchy';
import { isWithdrawn } from '@/models/controlDiff';
import { logger } from '@/shared/logger';
import {
  INFORMATION_CORRELATION_KEY,
  ISMS_CORRELATION_KEY,
  assetCorrelationKey,
  categoryCorrelationKey,
} from './bootstrapProvenance';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildOverallSystemCharacteristics,
  buildControlImplementation,
  resolveAssetCategory,
  uniqueCatalogControls,
  withdrawnControlsWarning,
  type BootstrapProfilePlan,
  type BootstrapSspPlan,
} from './planBuilders';
import type { GenerateResult } from './generateNist';
import { bsiGroups } from './groupPlans';
import { missingInformationTypesWarning, resolveInformationTypes, unionInformationTypes, withoutOwnAssets } from './informationTypes';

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
  const warnings = withdrawnControlsWarning('catalog', catalogTitle, withdrawnControlIds.length);
  const infoTypes = resolveInformationTypes(assets, params.defaultInformationTypes);
  const allInformationTypes = unionInformationTypes([...infoTypes.byAssetId.values()]);
  const needs = assets.map((a) => a.securitySensitivityLevel);

  const unknownTitles = unknownCategoryTitles(controls, categoryRows);
  if (unknownTitles.length > 0) {
    warnings.push({ code: 'bootstrap-categories-unknown', params: { title: catalogTitle, categories: unknownTitles.join(', ') } });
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
    warnings.push({ code: 'bootstrap-no-isms', params: { title: catalogTitle, system: ismsSystemName } });
  } else {
    plans.push({
      correlationKey: ISMS_CORRELATION_KEY,
      baseline: planProfile(ISMS_CORRELATION_KEY, ismsSystemName, ismsControls),
      systemCharacteristics: buildOverallSystemCharacteristics(ismsSystemName, ISMS_CORRELATION_KEY, allInformationTypes, needs),
      controlImplementation: buildControlImplementation(
        `Bootstrapped from catalog "${catalogTitle}" (BSI-style, ISMS-wide).`,
        ismsControls,
      ),
      withdrawnControlIds,
    });
  }

  // Controls per category (or set of them), computed once rather than per asset: the ancestor chain is
  // resolved once and controlMatchesAnyTitle checks against that precomputed set.
  const controlsByCategory = new Map<string, Control[]>();
  const covered = new Set<string>();
  const dataAssets: Asset[] = [];
  for (const asset of assets) {
    const resolved = resolveAssetCategory(asset, typeByUuid, byUuid);
    if (!resolved.ok) {
      warnings.push(resolved.warning);
      continue;
    }
    const { category, categories } = resolved;
    if (categories.some((c) => ancestorChain(c.uuid, byUuid).includes(INFORMATION_CATEGORY))) dataAssets.push(asset);
    const key = categories.map((c) => c.uuid).sort().join('+');
    const title = categories.map((c) => c.title).join(', ');
    let matching = controlsByCategory.get(key);
    if (!matching) {
      const eligibleTitles = new Set(categories.flatMap((c) => categoryTitlesInChain(c.uuid, byUuid)));
      for (const t of eligibleTitles) covered.add(t);
      matching = controls.filter((c) => controlMatchesAnyTitle(c, eligibleTitles));
      controlsByCategory.set(key, matching);
    }
    if (matching.length === 0) {
      warnings.push({
        code: 'bootstrap-asset-no-control',
        params: { id: asset.assetId, name: asset.name, title: catalogTitle, category: title },
      });
      continue;
    }
    const correlationKey = assetCorrelationKey(asset.assetId);
    plans.push({
      correlationKey,
      baseline: planProfile(categoryCorrelationKey(key), title, matching, title),
      systemCharacteristics: buildAssetSystemCharacteristics(asset, correlationKey, infoTypes.byAssetId.get(asset.assetId)),
      controlImplementation: buildControlImplementation(
        `Bootstrapped from catalog "${catalogTitle}" (BSI-style).`,
        matching,
      ),
      withdrawnControlIds,
      groups: bsiGroups(resolved.type, category, byUuid),
      inventoryItems: [buildAssetInventoryItem(asset, typeByUuid.get(asset.assetType))],
      ...(asset.responsible ? { owner: asset.responsible } : {}),
    });
  }

  // Information exists wherever an asset names information types: one SSP for all of it, as BSI lets similar assets be one (ADR-0108 §5).
  const information = byUuid.get(DATA_CATEGORY) ?? byUuid.get(INFORMATION_CATEGORY);
  const { shared, elsewhere } = withoutOwnAssets(allInformationTypes, dataAssets);
  if (information && shared.length > 0) {
    const titles = categoryTitlesInChain(information.uuid, byUuid);
    const matching = controls.filter((c) => controlMatchesAnyTitle(c, new Set(titles)));
    if (matching.length > 0) {
      for (const t of titles) covered.add(t);
      plans.push({
        correlationKey: INFORMATION_CORRELATION_KEY,
        baseline: planProfile(categoryCorrelationKey(information.uuid), information.title, matching, information.title),
        systemCharacteristics: buildOverallSystemCharacteristics([...titles].reverse().join(' und '), INFORMATION_CORRELATION_KEY, shared, needs),
        controlImplementation: buildControlImplementation(`Bootstrapped from catalog "${catalogTitle}" (BSI-style, all information).`, matching),
        withdrawnControlIds,
        groups: bsiGroups(undefined, information, byUuid),
        informationTypesElsewhere: elsewhere,
      });
    }
  }

  // Only assets that got an SSP: a skipped asset has its own warning already.
  const planned = new Set(plans.map((p) => p.correlationKey));
  const missing = infoTypes.missing.filter((id) => planned.has(assetCorrelationKey(id)));
  // The ISMS SSP holds the union: empty only when no asset in scope has any information type.
  if (planned.has(ISMS_CORRELATION_KEY) && allInformationTypes.length === 0) {
    missing.unshift(ismsSystemName);
  }
  warnings.push(...missingInformationTypesWarning(missing));
  return { plans, profiles: [...profilePlans.values()], warnings, uncovered: uncoveredCategories(controls, covered, categoryRows), covered: categoryRows.filter((r) => covered.has(normalizeCategoryTitle(r.title))).map((r) => r.uuid) };
}
