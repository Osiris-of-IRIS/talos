/**
 * Single-System SSP bootstrap (ADR-0026 §MVP-Feedback "Single System" variant, T-301 follow-up):
 * the user picks exactly one asset and one baseline source (a workspace catalog *or* profile) and
 * gets back one SSP for that asset holding every control the source resolves to — no
 * target-object-category filtering, unlike BSI-style. Baseline (ADR-0054 §6, PO Q5 2026-12-14): a
 * picked profile is imported as it is; a picked catalog gets one shared include-all profile per
 * catalog ("<catalog> — all controls", correlation key `catalog:<uuid>`), which the SSP imports.
 */
import type { Asset, AssetType } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { StoredArtifact } from '@/data/db';
import { resolveProfileControlIds } from '@/data/profileImportResolution';
import { isWithdrawn } from '@/models/controlDiff';
import { assetCorrelationKey, catalogCorrelationKey } from './bootstrapProvenance';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildControlImplementationFromIds,
  uniqueCatalogControls,
  withdrawnControlsWarning,
  type BaselineRef,
  type BootstrapProfilePlan,
  type BootstrapSspPlan,
} from './planBuilders';
import { missingInformationTypesWarning, resolveInformationTypes } from './informationTypes';
import type { GenerateResult } from './generateNist';

/** `uuid` is the workspace record uuid (defaults to the document uuid), needed for the baseline. */
export type SingleSystemSource =
  | { type: 'catalog'; catalog: Catalog; uuid?: string }
  | { type: 'profile'; profile: Profile; uuid?: string };

export interface GenerateSingleSystemParams {
  asset: Asset;
  assetType: AssetType | undefined;
  source: SingleSystemSource;
  /** Only needed to resolve a profile source's own imports (`resolveProfileControlIds`) — unused
   * for a catalog source. */
  catalogs: StoredArtifact<Catalog>[];
  profiles: StoredArtifact<Profile>[];
  /** The whole asset list, so the asset can inherit by location (ADR-0056); default: the asset alone. */
  workspaceAssets?: Asset[];
  /** Comma-separated information types if the asset has none (ADR-0056). */
  defaultInformationTypes?: string;
}

export function generateSingleSystem(params: GenerateSingleSystemParams): GenerateResult {
  const { asset, assetType, source, catalogs, profiles } = params;
  const warnings: string[] = [];
  const infoTypes = resolveInformationTypes(params.workspaceAssets ?? [asset], params.defaultInformationTypes);
  const assetInfoTypes = infoTypes.byAssetId.get(asset.assetId) ?? [];
  warnings.push(...missingInformationTypesWarning(assetInfoTypes.length === 0 ? [asset.assetId] : []));

  let controlIds: string[];
  let withdrawnControlIds: string[];
  let sourceLabel: string;
  if (source.type === 'catalog') {
    const controls = uniqueCatalogControls(source.catalog);
    controlIds = controls.map((c) => c.id);
    withdrawnControlIds = controls.filter(isWithdrawn).map((c) => c.id);
    sourceLabel = `catalog "${source.catalog.metadata.title}"`;
  } else {
    const resolution = resolveProfileControlIds(source.profile, catalogs, profiles);
    controlIds = resolution.controlIds;
    withdrawnControlIds = resolution.withdrawnIds;
    sourceLabel = `profile "${source.profile.metadata.title}"`;
    if (resolution.hasUnresolvedAll) {
      warnings.push(
        `Profile "${source.profile.metadata.title}" has an import (possibly nested inside another profile) that could not be fully resolved — a dangling reference or a profile-of-profile cycle; some controls may be missing.`,
      );
    }
  }
  const withdrawn = new Set(withdrawnControlIds);
  controlIds = controlIds.filter((id) => !withdrawn.has(id));
  warnings.push(...withdrawnControlsWarning(`The chosen ${sourceLabel}`, withdrawn.size));
  if (controlIds.length === 0) {
    warnings.push(`The chosen ${sourceLabel} resolves to no controls.`);
  }

  const profilePlans: BootstrapProfilePlan[] = [];
  let baseline: BaselineRef;
  if (source.type === 'catalog') {
    const catalogUuid = source.uuid ?? source.catalog.uuid;
    const key = catalogCorrelationKey(catalogUuid);
    profilePlans.push({
      correlationKey: key,
      title: `${source.catalog.metadata.title} — all controls`,
      catalogUuid,
      catalogTitle: source.catalog.metadata.title,
      controlIds: [],
      includeAll: true,
      assessmentControls: uniqueCatalogControls(source.catalog).filter((c) => !isWithdrawn(c)),
    });
    baseline = { kind: 'generated', correlationKey: key };
  } else {
    baseline = { kind: 'profile', profileUuid: source.uuid ?? source.profile.uuid, title: source.profile.metadata.title };
  }

  const correlationKey = assetCorrelationKey(asset.assetId);
  const plan: BootstrapSspPlan = {
    correlationKey,
    baseline,
    systemCharacteristics: buildAssetSystemCharacteristics(asset, correlationKey, assetInfoTypes),
    controlImplementation: buildControlImplementationFromIds(
      `Bootstrapped from ${sourceLabel} (Single-System style).`,
      controlIds,
    ),
    withdrawnControlIds,
    inventoryItems: [buildAssetInventoryItem(asset, assetType)],
  };

  return { plans: [plan], profiles: profilePlans, warnings };
}
