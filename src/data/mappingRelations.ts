/**
 * Which controls of other standards the workspace's mappings relate to the controls of one catalog
 * (ADR-0073 §1–§2). O(mapped items) to build, one map lookup per control. Pure.
 * Decision IDs: ADR-0073, ADR-0071.
 */
import type { CatalogIndex } from './catalogResolution';
import type { StoredArtifact } from './db';
import { controlKeys, isUuidKey, resolveMappings, type MappedItem, type MappingSide } from './mappingResolution';
import type { Control } from '@/models/control';
import type { MappingCollection } from '@/models/mappingCollection';

export interface RelatedControl {
  mappingUuid: string;
  idRef: string;
  name: string;
  relationship: string;
  /** `to-this`: the other control is <relationship> this one; `from-this`: this one is <relationship> the other. */
  direction: 'to-this' | 'from-this';
}

export type RelatedControls = ReadonlyMap<string, readonly RelatedControl[]>;

export function relatedControls(
  collections: readonly StoredArtifact<MappingCollection>[],
  index: CatalogIndex,
  catalogUuid: string,
): RelatedControls {
  const related = new Map<string, RelatedControl[]>();
  const add = (
    mappingUuid: string,
    side: MappingSide,
    here: MappedItem[],
    others: MappedItem[],
    relationship: string,
    direction: RelatedControl['direction'],
  ) => {
    for (const { key } of here) {
      if (!key || !(isUuidKey(key) || side.uuid === catalogUuid)) continue;
      const list = related.get(key) ?? [];
      related.set(key, list);
      for (const { idRef, name } of others) {
        const known = list.some(
          (r) => r.mappingUuid === mappingUuid && r.idRef === idRef && r.relationship === relationship && r.direction === direction,
        );
        if (!known) list.push({ mappingUuid, idRef, name, relationship, direction });
      }
    }
  };
  for (const { uuid, artifact } of collections) {
    for (const m of resolveMappings(artifact, index)) {
      for (const row of m.rows) {
        if (row.relationship === 'no-relationship') continue;
        add(uuid, m.target, row.targets, row.sources, row.relationship, 'to-this');
        add(uuid, m.source, row.sources, row.targets, row.relationship, 'from-this');
      }
    }
  }
  return related;
}

export const relatedTo = (related: RelatedControls, control: Control): RelatedControl[] =>
  controlKeys(control).flatMap((key) => related.get(key) ?? []);

/** Title per mapping collection, with the version where two share a title. */
export function mappingNames(
  collections: readonly StoredArtifact<MappingCollection>[],
): Map<string, string> {
  const count = new Map<string, number>();
  for (const { artifact } of collections) {
    count.set(artifact.metadata.title, (count.get(artifact.metadata.title) ?? 0) + 1);
  }
  return new Map(
    collections.map(({ uuid, artifact: { metadata } }) => [
      uuid,
      count.get(metadata.title)! > 1 ? `${metadata.title} (${metadata.version})` : metadata.title,
    ]),
  );
}
