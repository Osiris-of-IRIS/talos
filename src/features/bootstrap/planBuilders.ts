/**
 * Shared building blocks for the SSP-bootstrap generators (ADR-0026): the target-artifact shape
 * (`BootstrapSspPlan`), per-asset `system-characteristics` seeding, and catalog-control dedupe
 * (a control can be indexed twice — literal id + `_uuid` alt-identifier form, ADR-0021 — under
 * the same object reference).
 */
import type { AppMessage } from '@/models/appMessage';
import { isHighNeed } from '@/models/protectionNeed';
import { indexCatalogControls } from '@/data/catalogResolution';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import { categoryUuidsOf, type Asset, type AssetType } from '@/models/asset';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import type { Prop } from '@/models/oscalBase';
import type { InventoryItem, SspControlImplementation, SystemCharacteristics } from '@/models/ssp';
import { withBootstrapSource } from './bootstrapProvenance';
import type { PlannedGroup } from './groupPlans';
import { parseInformationTypes } from './informationTypes';
import type { ResponsibilityPlan } from './responsibilities';

/** The profile a generated SSP imports (ADR-0053): a picked workspace profile (NIST-style) or a
 * profile generated in the same run (BSI-style), referenced by its correlation key. */
export type BaselineRef =
  | { kind: 'profile'; profileUuid: string; title: string }
  | { kind: 'generated'; correlationKey: string };

/** A generated (or to-be-updated) BSI-style baseline profile (ADR-0053 §1): selects `controlIds`
 * from one catalog. Correlated to its target-object category / the ISMS sentinel. */
export interface BootstrapProfilePlan {
  correlationKey: string;
  title: string;
  catalogUuid: string;
  catalogTitle: string;
  controlIds: string[];
  /** The target-object category it is for, as BSI's scope of the profile (ADR-0088); absent for the ISMS and for all controls. */
  targetObjects?: string;
  /** Include all controls of the catalog instead of `controlIds` (Single System, ADR-0054 §6). */
  includeAll?: boolean;
  /** The selected catalog controls: those without their own assessment objectives get generated
   * ones as profile alters (ADR-0057 §4). Absent = leave the profile's modify as it is. */
  assessmentControls?: Control[];
  /** Controls left out as withdrawn; a profile that already selects one keeps it (ADR-0055). */
  withdrawnControlIds?: readonly string[];
  /** Who is responsible, as values of parameters (ADR-0099 §2); absent = they stay as they are. */
  responsibilities?: ResponsibilityPlan;
  /** A profile a run made before that was picked as the baseline: only its responsibilities change (ADR-0099 §2). */
  onlyResponsibilities?: true;
}

/** A generated (or to-be-updated) SSP body, correlated to its source asset / the ISMS sentinel. */
export interface BootstrapSspPlan {
  correlationKey: string;
  /** The SSP's `import-profile` (every methodology since ADR-0054 §6); absent = left as it is. */
  baseline?: BaselineRef;
  systemCharacteristics: SystemCharacteristics;
  controlImplementation: SspControlImplementation;
  /** The SSP groups it belongs to, the outer one first (ADR-0087); absent = memberships stay as they are. */
  groups?: PlannedGroup[];
  /** One inventory-item for the source asset (ADR-0031); absent for the BSI ISMS-wide plan, which
   * isn't itself an asset. */
  inventoryItems?: InventoryItem[];
  /** Controls left out as withdrawn; an SSP that already has one keeps it (ADR-0055). */
  withdrawnControlIds?: readonly string[];
  /** Responsible roles of its requirements (ADR-0099 §2); absent = they stay as they are. */
  responsibilities?: ResponsibilityPlan;
  /** Who answers for the asset, as its list says (ADR-0099 §5). */
  owner?: string;
  /** Information types that got an SSP of their own and leave this one, unless somebody described them here (ADR-0108 §6). */
  informationTypesElsewhere?: string[];
}

/** Every distinct control in a catalog (deduped across its literal-id / alt-id index entries). */
export function uniqueCatalogControls(catalog: Catalog): Control[] {
  return [...new Set(indexCatalogControls(catalog).values())];
}

/** The warning about controls a generator left out as withdrawn (ADR-0055); none for none. */
export function withdrawnControlsWarning(kind: 'catalog' | 'profile', title: string, count: number): AppMessage[] {
  return count === 0 ? [] : [{ code: `bootstrap-${kind}-withdrawn`, params: { title, count } }];
}

/** One OSCAL information type per name (title and description are the name, ADR-0026). */
function informationTypesOf(names: readonly string[]) {
  return names.map((name) => ({ title: name, description: name }));
}

/** Seed `system-characteristics` from an asset's CSV fields, tagged with its correlation key.
 * `informationTypes` is the resolved list (ADR-0056); default: the asset's own cell. */
export function buildAssetSystemCharacteristics(
  asset: Asset,
  correlationKey: string,
  informationTypes: readonly string[] = parseInformationTypes(asset.informationTypes),
): SystemCharacteristics {
  return {
    systemIds: [],
    systemName: asset.name,
    description: asset.description || asset.name,
    props: withBootstrapSource(undefined, correlationKey),
    systemInformation: { informationTypes: informationTypesOf(informationTypes) },
    status: { state: 'operational' },
    authorizationBoundary: { description: '' },
    ...(asset.securitySensitivityLevel
      ? { securitySensitivityLevel: asset.securitySensitivityLevel }
      : {}),
  };
}

/** Seed `system-characteristics` for a BSI-style SSP that stands for no single asset: the ISMS as a whole, with every
 * information type of the assets in scope (ADR-0056), or their information (ADR-0108). */
export function buildOverallSystemCharacteristics(
  systemName: string,
  correlationKey: string,
  informationTypes: readonly string[] = [],
  /** Those of the assets in scope: the highest one is the need of the whole (ADR-0098 §2). */
  needs: readonly (string | undefined)[] = [],
): SystemCharacteristics {
  const high = needs.filter((n) => isHighNeed(n));
  const need = high.find((n) => /hoch|high/i.test(n ?? '')) ?? high[0] ?? needs.find((n) => n?.trim());
  return {
    systemIds: [],
    systemName,
    description: systemName,
    props: withBootstrapSource(undefined, correlationKey),
    systemInformation: { informationTypes: informationTypesOf(informationTypes) },
    status: { state: 'operational' },
    authorizationBoundary: { description: '' },
    ...(need ? { securitySensitivityLevel: need } : {}),
  };
}

export type AssetCategoryResolution =
  { ok: true; category: TargetObjectCategory; categories: TargetObjectCategory[]; type: AssetType } | { ok: false; warning: AppMessage };

/**
 * Resolve an asset's `assetType` to its mapped `TargetObjectCategory`, shared by both generators
 * (NIST/BSI) so the resolution rule and warning wording can't silently drift between them. Returns
 * a warning (asset skipped, not an error) when the type or its category mapping is missing or
 * doesn't resolve against the loaded hierarchy. `category` is the first of its `categories`.
 */
export function resolveAssetCategory(
  asset: Asset,
  typeByUuid: Map<string, AssetType>,
  byUuid: Map<string, TargetObjectCategory>,
): AssetCategoryResolution {
  const type = typeByUuid.get(asset.assetType);
  const categories = type ? categoryUuidsOf(type).flatMap((uuid) => byUuid.get(uuid) ?? []) : [];
  const [category] = categories;
  if (!type || !category || categories.length < categoryUuidsOf(type).length) {
    return {
      ok: false,
      warning: { code: 'bootstrap-asset-no-category', params: { id: asset.assetId, name: asset.name } },
    };
  }
  return { ok: true, category, categories, type };
}

/**
 * Build a single `inventory-item` from an asset (ADR-0031): a fresh real `uuid` is minted (OSCAL
 * requires one — the asset's own tracking code is not a uuid), carrying `asset-id`/`asset-type`
 * plus every populated optional prop as `props[]`. A prop is included only when the asset has a
 * value for it — never emitted blank.
 */
export function buildAssetInventoryItem(
  asset: Asset,
  assetType: AssetType | undefined,
): InventoryItem {
  const props: Prop[] = [
    { name: 'asset-id', value: asset.assetId },
    { name: 'asset-type', value: assetType?.oscalAssetType || assetType?.title || asset.assetType },
  ];
  const optionalProps: [string, string | undefined][] = [
    ['ipv4-address', asset.ipv4Address],
    ['ipv6-address', asset.ipv6Address],
    ['fqdn', asset.fqdn],
    ['netbios-name', asset.netbiosName],
    ['mac-address', asset.macAddress],
    ['serial-number', asset.serialNumber],
    ['physical-location', asset.physicalLocation],
    ['vendor-name', asset.vendorName],
    ['uri', asset.uri],
    ['is-scanned', asset.isScanned],
  ];
  for (const [name, value] of optionalProps) {
    if (value) props.push({ name, value });
  }
  return {
    uuid: globalThis.crypto.randomUUID(),
    description: asset.description || asset.name,
    props,
  };
}

const assetIdOf = (item: InventoryItem) => item.props?.find((p) => p.name === 'asset-id')?.value;

/** `next` with the uuids `current` has for the same assets: assessment plans name inventory items by uuid, and
 * OSCAL wants it stable across revisions of a document (ADR-0053 §3, ADR-0068 §3). */
export function withKnownInventoryUuids(
  next: InventoryItem[] | undefined,
  current: readonly InventoryItem[] | undefined,
): InventoryItem[] | undefined {
  const known = new Map((current ?? []).map((i) => [assetIdOf(i), i.uuid]));
  return next?.map((item) => ({ ...item, uuid: (assetIdOf(item) && known.get(assetIdOf(item))) || item.uuid }));
}

/** Build `control-implementation.implemented-requirements` from a set of controls (no by-components — see ADR-0026). */
export function buildControlImplementation(
  description: string,
  controls: Control[],
): SspControlImplementation {
  return {
    description,
    implementedRequirements: controls.map((c) => ({
      uuid: globalThis.crypto.randomUUID(),
      controlId: c.id,
    })),
  };
}

/** Same as `buildControlImplementation`, from already-resolved control ids rather than `Control`
 * objects — the Single-System generator's profile-sourced path only has ids (`resolveProfileControlIds`
 * resolves against a profile's own imports, which doesn't hand back full `Control` objects when
 * those ids were named explicitly rather than expanded from a catalog). */
export function buildControlImplementationFromIds(
  description: string,
  controlIds: string[],
): SspControlImplementation {
  return {
    description,
    implementedRequirements: controlIds.map((controlId) => ({
      uuid: globalThis.crypto.randomUUID(),
      controlId,
    })),
  };
}
