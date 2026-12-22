/**
 * The rows of a mapping collection with the controls they name (ADR-0071 §2). A control is looked up in
 * the catalog or profile the mapping names, found through the shared reference resolver (ADR-0067): by id,
 * then `alt-identifier`, then a UUID in any catalog of the workspace (ADR-0073 §1), then label. The label
 * comes last because BSI's labels move between controls: many old ids in its mappings are the label of
 * another control today. A label two controls share finds neither. For display only: to decide whether a
 * mapped control *is* a certain control, compare `key` with `controlKeys` (ADR-0073 §1).
 * Tolerates missing parts: a file that is not compliant still opens. O(controls + mapped items). Pure. Decision IDs: ADR-0071, ADR-0073, ADR-0067, ADR-0021, ADR-0055.
 */
import {
  findSourceEntry,
  normalizeControlIdKey,
  resolveControl,
  uniqueCatalogControlEntries,
  type CatalogIndex,
  type SourceEntry,
} from './catalogResolution';
import type { Control } from '@/models/control';
import {
  mappingsOf,
  type ControlMapping,
  type GapSummary,
  type MappingCollection,
  type MappingItem,
  type MappingResource,
} from '@/models/mappingCollection';
import type { BackMatter, OscalArtifactType } from '@/models/oscalBase';
import { getControlAltIdentifier } from '@/models/controlDisplay';
import { getLabel, getReadableId } from '@/models/readableId';

export interface MappedItem {
  idRef: string;
  /** What to show: the control's readable name, else the reference's own label, else its id. */
  name: string;
  control?: Control;
  foundBy?: 'id' | 'alt-identifier' | 'elsewhere' | 'label';
  /** Which control is meant, comparable with `controlKeys`; absent for a statement. */
  key?: string;
}

export interface MappingSide {
  name: string;
  /** The workspace document, if found. */
  uuid?: string;
  kind?: SourceEntry['kind'];
  /** True when a control not found there is known to be absent (a profile may not resolve fully). */
  complete?: boolean;
}

/** A key that names one control everywhere: BSI's `_{uuid}` form (ADR-0021). */
export const isUuidKey = (key: string) => /^_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key);

/** The keys a mapped item may name this control by: its id, and its `alt-identifier`. */
export function controlKeys(control: Control): string[] {
  const alt = getControlAltIdentifier(control);
  return [...new Set([control.id, ...(alt ? [`_${alt}`] : [])].map(normalizeControlIdKey))];
}

/** The `alt-identifier` if there is one: the plain id next to it may be another control's today (ADR-0073 §1). */
function itemKey(item: MappingItem): string | undefined {
  if (item.type !== 'control') return undefined;
  const alt = item.props?.find((p) => p.name === 'alt-identifier')?.value;
  return normalizeControlIdKey(alt ? `_${alt}` : item.idRef);
}

export interface MappingRow {
  uuid: string;
  relationship: string;
  sources: MappedItem[];
  targets: MappedItem[];
  remarks?: string;
}

export interface ResolvedMapping {
  mapping: ControlMapping;
  source: MappingSide;
  target: MappingSide;
  rows: MappingRow[];
  unmappedSources: MappedItem[];
  unmappedTargets: MappedItem[];
}

/** The document types a mapping's `source-resource` / `target-resource` may name. */
export function mappedTypes(resource: MappingResource | undefined): readonly OscalArtifactType[] {
  return resource?.type === 'catalog' || resource?.type === 'profile'
    ? [resource.type]
    : ['catalog', 'profile'];
}

/** The controls of a source by label; a label used twice names none. */
function labelIndex(entry: SourceEntry | undefined): Map<string, Control | null> {
  const byLabel = new Map<string, Control | null>();
  for (const [, control] of entry ? uniqueCatalogControlEntries(entry.controlsById) : []) {
    const label = getLabel(control.props);
    if (label) byLabel.set(label, byLabel.has(label) ? null : control);
  }
  return byLabel;
}

type Finder = (item: MappingItem) => MappedItem;

function finderFor(entry: SourceEntry | undefined, index: CatalogIndex): Finder {
  const byLabel = labelIndex(entry);
  const find = (item: MappingItem): Pick<MappedItem, 'control' | 'foundBy'> => {
    const key = itemKey(item);
    if (!key) return {};
    const byId = entry?.controlsById.get(normalizeControlIdKey(item.idRef));
    if (byId) return { control: byId, foundBy: 'id' };
    const byAltId = entry?.controlsById.get(key);
    if (byAltId) return { control: byAltId, foundBy: 'alt-identifier' };
    const elsewhere = isUuidKey(key) ? resolveControl(index, key)?.control : undefined;
    if (elsewhere) return { control: elsewhere, foundBy: 'elsewhere' };
    const label = getLabel(item.props);
    const labelled = (label && byLabel.get(label)) || byLabel.get(item.idRef);
    return labelled ? { control: labelled, foundBy: 'label' } : {};
  };
  return (item) => {
    const found = find(item);
    const key = itemKey(item);
    return {
      idRef: item.idRef,
      ...(key ? { key } : {}),
      name: found.control ? getReadableId(found.control) : (getLabel(item.props) ?? item.idRef),
      ...found,
    };
  };
}

const unmapped = (gap: GapSummary | undefined, find: Finder) =>
  (gap?.unmappedControls ?? [])
    .flatMap((s) => s.withIds ?? [])
    .map((idRef) => find({ type: 'control', idRef }));

export function resolveMappings(
  collection: MappingCollection,
  index: CatalogIndex,
): ResolvedMapping[] {
  const sideOf = (
    resource: MappingResource | undefined,
    backMatter: BackMatter | undefined,
  ): [MappingSide, Finder] => {
    const entry = findSourceEntry(index, resource?.href, backMatter, mappedTypes(resource));
    const named = backMatter?.resources?.find((r) => `#${r.uuid}` === resource?.href);
    const side = entry
      ? { name: entry.title, uuid: entry.uuid, kind: entry.kind, complete: entry.complete ?? false }
      : { name: named?.title ?? (resource?.href || '—') };
    return [side, finderFor(entry, index)];
  };
  return mappingsOf(collection).map((mapping) => {
    const [source, findSource] = sideOf(mapping.sourceResource, collection.backMatter);
    const [target, findTarget] = sideOf(mapping.targetResource, collection.backMatter);
    return {
      mapping,
      source,
      target,
      rows: (mapping.maps ?? []).map((m) => ({
        uuid: m.uuid,
        relationship: m.relationship,
        sources: (m.sources ?? []).map(findSource),
        targets: (m.targets ?? []).map(findTarget),
        ...(m.remarks ? { remarks: m.remarks } : {}),
      })),
      unmappedSources: unmapped(mapping.sourceGapSummary, findSource),
      unmappedTargets: unmapped(mapping.targetGapSummary, findTarget),
    };
  });
}

/** `row` contains `needle` (lower case) in an id, name, title or remark. */
export function rowMatches(row: MappingRow, needle: string): boolean {
  return [...row.sources, ...row.targets]
    .flatMap((i) => [i.idRef, i.name, i.control?.title])
    .concat(row.remarks)
    .some((text) => text?.toLowerCase().includes(needle));
}
