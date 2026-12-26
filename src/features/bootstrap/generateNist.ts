/**
 * NIST-style SSP bootstrap (ADR-0026, ADR-0053 §2): one SSP per "system"-typed asset — an asset
 * whose mapped target-object-category has `Typ === "IT-Systeme"` in the BSI hierarchy — with
 * `system-characteristics` seeded from the asset and `control-implementation` populated with every
 * control the picked baseline profile resolves to (NIST style does not filter by
 * target-object-category). Every SSP imports that profile.
 */
import type { AppMessage } from '@/models/appMessage';
import type { Asset, AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { StoredArtifact } from '@/data/db';
import { buildCategoryIndex, type UncoveredCategory } from '@/data/targetObjectHierarchy';
import { resolveProfileControlIds } from '@/data/profileImportResolution';
import { assetCorrelationKey } from './bootstrapProvenance';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildControlImplementationFromIds,
  resolveAssetCategory,
  withdrawnControlsWarning,
  type BootstrapProfilePlan,
  type BootstrapSspPlan,
} from './planBuilders';
import { nistGroups } from './groupPlans';
import { missingInformationTypesWarning, resolveInformationTypes } from './informationTypes';

const SYSTEM_TYP = 'IT-Systeme';

export interface GenerateNistParams {
  assets: Asset[];
  assetTypes: AssetType[];
  categoryRows: TargetObjectCategory[];
  /** The baseline every generated SSP imports (PO decision Q6, 2026-11-16). */
  profile: StoredArtifact<Profile>;
  /** Workspace catalogs and profiles, to resolve the baseline's imports. */
  catalogs: StoredArtifact<Catalog>[];
  profiles: StoredArtifact<Profile>[];
  /** Comma-separated information types for assets that have none (ADR-0056). */
  defaultInformationTypes?: string;
}

export interface GenerateResult {
  plans: BootstrapSspPlan[];
  /** Baseline profiles to create or update before the SSPs (BSI-style only, ADR-0053 §1). */
  profiles: BootstrapProfilePlan[];
  warnings: AppMessage[];
  /** BSI-style only: categories no asset has, with their controls (ADR-0102 §3). */
  uncovered?: UncoveredCategory[];
  /** BSI-style only: ids of the categories that have an asset, with those above them (ADR-0108 §3). */
  covered?: string[];
}

export function generateNist(params: GenerateNistParams): GenerateResult {
  const { assets, assetTypes, categoryRows, profile, catalogs, profiles } = params;
  const typeByUuid = new Map(assetTypes.map((t) => [t.uuid, t]));
  const byUuid = buildCategoryIndex(categoryRows);
  const title = profile.artifact.metadata.title;
  const resolution = resolveProfileControlIds(profile.artifact, catalogs, profiles);
  const withdrawn = new Set(resolution.withdrawnIds);
  const controlIds = resolution.controlIds.filter((id) => !withdrawn.has(id));
  const warnings = withdrawnControlsWarning('profile', title, withdrawn.size);
  const infoTypes = resolveInformationTypes(assets, params.defaultInformationTypes);

  if (resolution.hasUnresolvedAll) {
    warnings.push({ code: 'bootstrap-profile-unresolved', params: { title } });
  }
  if (controlIds.length === 0) {
    warnings.push({ code: 'bootstrap-profile-empty', params: { title } });
  }

  const plans: BootstrapSspPlan[] = [];
  for (const asset of assets) {
    const resolved = resolveAssetCategory(asset, typeByUuid, byUuid);
    if (!resolved.ok) {
      warnings.push(resolved.warning);
      continue;
    }
    if (!resolved.categories.some((c) => c.typ === SYSTEM_TYP)) continue; // not a "system"-typed asset — not an error, just excluded

    const correlationKey = assetCorrelationKey(asset.assetId);
    plans.push({
      correlationKey,
      baseline: { kind: 'profile', profileUuid: profile.uuid, title },
      systemCharacteristics: buildAssetSystemCharacteristics(asset, correlationKey, infoTypes.byAssetId.get(asset.assetId)),
      controlImplementation: buildControlImplementationFromIds(
        `Bootstrapped from profile "${title}" (NIST-style).`,
        controlIds,
      ),
      withdrawnControlIds: resolution.withdrawnIds,
      groups: nistGroups(resolved.type, { uuid: profile.uuid, title }),
      inventoryItems: [buildAssetInventoryItem(asset, typeByUuid.get(asset.assetType))],
      ...(asset.responsible ? { owner: asset.responsible } : {}),
    });
  }
  // Only the assets that got an SSP matter here (NIST-style skips non-system assets).
  const planned = new Set(plans.map((p) => p.correlationKey));
  warnings.push(...missingInformationTypesWarning(infoTypes.missing.filter((id) => planned.has(assetCorrelationKey(id)))));
  return { plans, profiles: [], warnings };
}
