/**
 * OSCAL mapping collection (`control-mapping` model, 1.2.x): how the controls of one catalog or profile
 * relate to those of another. TALOS reads it (PO Q11); everything else round-trips through the generic
 * codec. Decision IDs: ADR-0071, ADR-0003.
 */
import type { Link, MarkupMultiline, OscalArtifact, Prop, ResponsibleParty } from './oscalBase';

export interface MappingItem {
  /** `control` or `statement`. */
  type: string;
  idRef: string;
  props?: Prop[];
  links?: Link[];
  remarks?: MarkupMultiline;
}

export interface MappingEntry {
  uuid: string;
  /** What the source is to the target: `subset-of`, `equivalent-to`, … */
  relationship: string;
  sources: MappingItem[];
  targets: MappingItem[];
  props?: Prop[];
  remarks?: MarkupMultiline;
}

export interface MappingResource {
  type: string;
  href: string;
  remarks?: MarkupMultiline;
}

export interface GapSummary {
  uuid: string;
  unmappedControls: { withIds?: string[] }[];
}

/** How the mapping was made. */
export interface MappingFacts {
  method?: string;
  matchingRationale?: string;
  status?: string;
  mappingDescription?: MarkupMultiline;
}

export interface ControlMapping extends MappingFacts {
  uuid: string;
  sourceResource: MappingResource;
  targetResource: MappingResource;
  maps: MappingEntry[];
  remarks?: MarkupMultiline;
  sourceGapSummary?: GapSummary;
  targetGapSummary?: GapSummary;
}

export interface MappingCollection extends OscalArtifact {
  provenance: MappingFacts & { responsibleParties?: ResponsibleParty[]; remarks?: MarkupMultiline };
  /** The schema also allows one mapping without a list: read it through `mappingsOf`. */
  mappings: ControlMapping[];
}

export function mappingsOf(collection: MappingCollection): ControlMapping[] {
  const { mappings } = collection as { mappings?: ControlMapping | ControlMapping[] };
  return Array.isArray(mappings) ? mappings : mappings ? [mappings] : [];
}

/** The relationships OSCAL names; others are shown as written. */
export const MAPPING_RELATIONSHIPS = [
  'equivalent-to',
  'equal-to',
  'subset-of',
  'superset-of',
  'intersects-with',
  'no-relationship',
] as const;
