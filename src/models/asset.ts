/**
 * Asset / asset-type model for the SSP-bootstrap assistant (ADR-0026, ADR-0031, T-301). Not an
 * OSCAL artifact — TALOS-internal input data (an asset list + its taxonomy) that drives generation
 * of `SystemSecurityPlan` documents (including their `system-implementation.inventory-items`,
 * ADR-0031), never itself imported/exported as OSCAL. Column shapes mirror the golden data
 * (`tests/data/golden/community-institute`), which is itself the canonical three-file CSV format:
 * `asset_types.csv`, `assets.csv`, `mappings.csv` — plus a bespoke combined-JSON alternative.
 */
import { UserError, type AppMessage } from './appMessage';
import { parseCommaList } from '@/data/commaList';
import { parseCsv } from '@/data/csvParse';
import { stringifyCsv } from '@/data/csvStringify';

const ASSETS_CSV_HEADER = [
  'asset-id',
  'name',
  'asset-type',
  'description',
  'security-sensitivity-level',
  'information-types',
  'ipv4-address',
  'ipv6-address',
  'fqdn',
  'netbios-name',
  'mac-address',
  'serial-number',
  'physical-location',
  'vendor-name',
  'uri',
  'is-scanned',
  'located-in',
  'runs-on',
  'connected-to',
  'used-by',
  'responsible',
  'confidentiality',
  'integrity',
  'availability',
  'protection-need-kept',
  'protection-need-reason',
];

export interface AssetType {
  uuid: string;
  title: string;
  /** BSI target-object-category UUID this asset type maps to (`mappings.csv`), if any. */
  targetObjectCategoryUuid?: string;
  /** More of them, comma-separated: BSI allows several (STM.2.1.3), and `mappings.csv` has one row for each (ADR-0026 §2a). */
  furtherCategoryUuids?: string;
  /** NIST OSCAL `asset-type` prop enum value aligned to this type, where one clearly fits
   * (ADR-0031) — e.g. `network-router` → `router`. Absent when there's no honest equivalent;
   * generation then falls back to this type's own `title` (spec-legal: the enum allows other
   * values). */
  oscalAssetType?: string;
}

/**
 * A single asset. `assetId` is a free-form organizational tracking code (e.g. `C001`) — **not** an
 * OSCAL uuid (ADR-0031): OSCAL's `inventory-item.uuid` requires a real RFC4122 UUID, minted fresh
 * at bootstrap-generation time; `assetId` becomes that item's `props[name="asset-id"]` instead.
 * The optional fields below mirror `inventory-item`'s recognized props one-for-one; absent means
 * "not applicable/unknown for this asset" and the prop is omitted from generation entirely, never
 * emitted as a blank prop.
 */
export interface Asset {
  assetId: string;
  name: string;
  /** References `AssetType.uuid`. */
  assetType: string;
  description: string;
  securitySensitivityLevel: string;
  informationTypes: string;
  ipv4Address?: string;
  ipv6Address?: string;
  fqdn?: string;
  netbiosName?: string;
  macAddress?: string;
  serialNumber?: string;
  physicalLocation?: string;
  vendorName?: string;
  uri?: string;
  /** `'yes'` | `'no'` — matches the `is-scanned` prop's allowed values. */
  isScanned?: string;
  /** Relations to other assets (ADR-0091), each a comma-separated list of `assetId`s like `informationTypes`. `locatedIn` is one:
   * the room or building, or the provider who hosts it. */
  locatedIn?: string;
  runsOn?: string;
  /** Goes both ways; said at one of the two. */
  connectedTo?: string;
  usedBy?: string;
  /** Who answers for it: a person or unit by name, or a person's e-mail address (ADR-0099 §5). */
  responsible?: string;
  /** Protection need per goal, `normal` or `hoch`, taken over from the business processes (ADR-0110). */
  confidentiality?: string;
  integrity?: string;
  availability?: string;
  /** Goals (comma-separated) for which it stays lower than its processes ask for, and why. */
  needKept?: string;
  needReason?: string;
}

export const ASSET_RELATIONS = ['locatedIn', 'runsOn', 'connectedTo', 'usedBy'] as const;
export type AssetRelation = (typeof ASSET_RELATIONS)[number];

export interface AssetWorkspace {
  assetTypes: AssetType[];
  assets: Asset[];
}

/** @throws UserError when the cell is empty. */
export function requireField(row: Record<string, string>, key: string, file: string, index: number): string {
  const value = row[key];
  if (!value || value.trim() === '') {
    const line = index + 2; // behind the header, counted from 1
    throw new UserError('csv-field-missing', { file, row: line, field: key }, `${file} row ${line} is missing required field "${key}".`);
  }
  return value;
}

/** Parse `asset_types.csv` (columns: `uuid,title`, optional `oscal-asset-type`). */
export function parseAssetTypesCsv(text: string): AssetType[] {
  return uniqueTypes(parseCsv(text).map((row, i) => {
    const file = 'asset_types.csv';
    const oscalAssetType = row['oscal-asset-type']?.trim();
    return {
      uuid: requireField(row, 'uuid', file, i),
      title: requireField(row, 'title', file, i),
      ...(oscalAssetType ? { oscalAssetType } : {}),
    };
  }));
}

/** A blank/missing cell means the optional prop doesn't apply to this asset — `undefined`, not `''`. */
function optionalField(row: Record<string, string>, key: string): string | undefined {
  const value = row[key];
  return value && value.trim() !== '' ? value : undefined;
}

/**
 * Parse `assets.csv` (columns: `asset-id,name,asset-type,description,
 * security-sensitivity-level,information-types`, plus the optional inventory-item prop columns —
 * see the `Asset` doc comment). Every optional column is fine to omit from the file entirely.
 */
export function parseAssetsCsv(text: string): Asset[] {
  return uniqueAssets(parseCsv(text).map((row, i) => {
    const file = 'assets.csv';
    return {
      assetId: requireField(row, 'asset-id', file, i),
      name: requireField(row, 'name', file, i),
      assetType: requireField(row, 'asset-type', file, i),
      description: row.description ?? '',
      securitySensitivityLevel: row['security-sensitivity-level'] ?? '',
      informationTypes: row['information-types'] ?? '',
      ipv4Address: optionalField(row, 'ipv4-address'),
      ipv6Address: optionalField(row, 'ipv6-address'),
      fqdn: optionalField(row, 'fqdn'),
      netbiosName: optionalField(row, 'netbios-name'),
      macAddress: optionalField(row, 'mac-address'),
      serialNumber: optionalField(row, 'serial-number'),
      physicalLocation: optionalField(row, 'physical-location'),
      vendorName: optionalField(row, 'vendor-name'),
      uri: optionalField(row, 'uri'),
      isScanned: optionalField(row, 'is-scanned'),
      locatedIn: optionalField(row, 'located-in'),
      runsOn: optionalField(row, 'runs-on'),
      connectedTo: optionalField(row, 'connected-to'),
      usedBy: optionalField(row, 'used-by'),
      responsible: optionalField(row, 'responsible'),
      confidentiality: optionalField(row, 'confidentiality'),
      integrity: optionalField(row, 'integrity'),
      availability: optionalField(row, 'availability'),
      needKept: optionalField(row, 'protection-need-kept'),
      needReason: optionalField(row, 'protection-need-reason'),
    };
  }));
}

/** Serialize assets back to the `assets.csv` shape (the inverse of `parseAssetsCsv`) — used to download a selected subset (ADR-0027). */
export function serializeAssetsCsv(assets: Asset[]): string {
  return stringifyCsv(
    ASSETS_CSV_HEADER,
    assets.map((a) => ({
      'asset-id': a.assetId,
      name: a.name,
      'asset-type': a.assetType,
      description: a.description,
      'security-sensitivity-level': a.securitySensitivityLevel,
      'information-types': a.informationTypes,
      'ipv4-address': a.ipv4Address ?? '',
      'ipv6-address': a.ipv6Address ?? '',
      fqdn: a.fqdn ?? '',
      'netbios-name': a.netbiosName ?? '',
      'mac-address': a.macAddress ?? '',
      'serial-number': a.serialNumber ?? '',
      'physical-location': a.physicalLocation ?? '',
      'vendor-name': a.vendorName ?? '',
      uri: a.uri ?? '',
      'is-scanned': a.isScanned ?? '',
      'located-in': a.locatedIn ?? '',
      'runs-on': a.runsOn ?? '',
      'connected-to': a.connectedTo ?? '',
      'used-by': a.usedBy ?? '',
      responsible: a.responsible ?? '',
      confidentiality: a.confidentiality ?? '',
      integrity: a.integrity ?? '',
      availability: a.availability ?? '',
      'protection-need-kept': a.needKept ?? '',
      'protection-need-reason': a.needReason ?? '',
    })),
  );
}

/** Parse `mappings.csv` (columns: `asset_type_uuid,targetobj_class_uuid`) into a lookup map. */
export function parseAssetTypeMappingsCsv(text: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  parseCsv(text).forEach((row, i) => {
    const file = 'mappings.csv';
    const assetTypeUuid = requireField(row, 'asset_type_uuid', file, i);
    const categoryUuid = requireField(row, 'targetobj_class_uuid', file, i);
    map.set(assetTypeUuid, [...new Set([...(map.get(assetTypeUuid) ?? []), categoryUuid])]);
  });
  return map;
}

/** Merge a `mappings.csv` lookup into asset types. */
export function applyAssetTypeMappings(types: AssetType[], mappings: Map<string, string[]>): AssetType[] {
  return types.map((t) => {
    const [first, ...further] = mappings.get(t.uuid) ?? [];
    return first ? { ...t, targetObjectCategoryUuid: first, ...(further.length > 0 ? { furtherCategoryUuids: further.join(', ') } : {}) } : t;
  });
}

/** Every target-object category of an asset type. */
export const categoryUuidsOf = (type: AssetType): string[] =>
  type.targetObjectCategoryUuid ? [type.targetObjectCategoryUuid, ...parseCommaList(type.furtherCategoryUuids ?? '')] : [];

/** An id is the key an entry is stored by: of two with the same one, the first would be lost. */
function refuseTwice<T>(entries: T[], idOf: (entry: T) => string, code: 'asset-id-twice' | 'asset-type-twice'): T[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const id of entries.map(idOf)) (seen.has(id) ? twice : seen).add(id);
  if (twice.size > 0) {
    const ids = [...twice].join(', ');
    throw new UserError(code, { ids }, `Used more than once: ${ids}`);
  }
  return entries;
}
const uniqueAssets = (assets: Asset[]) => refuseTwice(assets, (a) => a.assetId, 'asset-id-twice');
const uniqueTypes = (types: AssetType[]) => refuseTwice(types, (t) => t.uuid, 'asset-type-twice');

/** The ids an asset names for a relation. */
export const relatedIds = (asset: Asset, relation: AssetRelation): string[] => parseCommaList(asset[relation] ?? '');

/** Cross-check every asset references a known asset type and known assets; returns what is wrong. */
export function crossCheckAssets(assets: Asset[], types: AssetType[]): AppMessage[] {
  const known = new Set(types.map((t) => t.uuid));
  const ids = new Set(assets.map((a) => a.assetId));
  const relations = assets.flatMap((a): AppMessage[] => {
    const unknown = ASSET_RELATIONS.flatMap((r) => relatedIds(a, r)).filter((id) => !ids.has(id));
    return unknown.length > 0 ? [{ code: 'asset-relation-unknown', params: { id: a.assetId, name: a.name, unknown: unknown.join(', ') } }] : [];
  });
  const unknownTypes = assets
    .filter((a) => !known.has(a.assetType))
    .map((a): AppMessage => ({ code: 'asset-type-unknown', params: { id: a.assetId, name: a.name, type: a.assetType } }));
  return [...unknownTypes, ...relations];
}

/**
 * Serialize the whole asset workspace (types + assets; `mappings.csv` is already folded into
 * `targetObjectCategoryUuid`, so no separate mappings shape is needed here) to a bespoke JSON
 * document — not an OSCAL artifact, same status as the CSV shape (ADR-0031).
 */
export function serializeAssetWorkspaceJson(types: AssetType[], assets: Asset[]): string {
  return JSON.stringify({ assetTypes: types, assets }, null, 2);
}

/** Parse a workspace JSON document produced by `serializeAssetWorkspaceJson` (or hand-authored to the same shape). */
export function parseAssetWorkspaceJson(text: string): AssetWorkspace {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new UserError('json-invalid', {}, 'Asset workspace file is not valid JSON.');
  }
  if (json === null || typeof json !== 'object') {
    throw new UserError('assets-json-shape', {}, 'Asset workspace JSON must be an object with "assetTypes" and "assets" arrays.');
  }
  const { assetTypes, assets } = json as Partial<AssetWorkspace>;
  if (!Array.isArray(assetTypes)) {
    throw new UserError('assets-json-shape', {}, 'Asset workspace JSON is missing an "assetTypes" array.');
  }
  if (!Array.isArray(assets)) {
    throw new UserError('assets-json-shape', {}, 'Asset workspace JSON is missing an "assets" array.');
  }
  return { assetTypes: uniqueTypes(assetTypes), assets: uniqueAssets(assets) };
}
