/**
 * Which controls BSI ties to which elementary threat, and which of them a system meets (ADR-0035, ADR-0098 §5): for the dashboard and the
 * drafts of the risk register (ADR-0114). Pure. Decision IDs: ADR-0035, ADR-0098, ADR-0114.
 */
import { isWithdrawn } from '@/models/controlDiff';
import { attributeValues } from '@/models/controlAttributes';
import type { Catalog } from '@/models/catalog';
import { controlStatus, isMet } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { FailedControls } from './assessedSsp';
import { controlIdKeys, indexCatalogControls, normalizeControlIdKey, uniqueCatalogControlEntries } from './catalogResolution';
import type { StoredArtifact } from './db';
import type { SspRequirements } from './sspRequirements';

export interface TaggedControl {
  /** What an SSP can call it: its id, or its alt-identifier (ADR-0021). */
  keys: string[];
  secLevel: string | undefined;
}

export interface ThreatIndex {
  /** Deduped by control-id across catalogs. */
  controls: Map<string, TaggedControl[]>;
  /** The catalogs that have such controls, also where another one had the same control first. */
  catalogs: Map<string, StoredArtifact<Catalog>[]>;
}

/** Reverse index: threat id -> every workspace-catalog control tagged with it. */
export function buildThreatToControlsIndex(catalogs: StoredArtifact<Catalog>[]): ThreatIndex {
  const controlsById = new Map<string, TaggedControl & { threatIds: string[] }>();
  const catalogsOf = new Map<string, StoredArtifact<Catalog>[]>();
  for (const record of catalogs) {
    const entries = uniqueCatalogControlEntries(indexCatalogControls(record.artifact));
    const named = new Set<string>();
    for (const [, control] of entries) {
      if (isWithdrawn(control)) continue; // asks nothing any more (ADR-0055 §5)
      const threatIds = attributeValues(control, 'threats');
      for (const id of threatIds) named.add(id);
      if (controlsById.has(control.id)) continue; // already recorded from another catalog
      const [secLevel] = attributeValues(control, 'securityLevel');
      controlsById.set(control.id, { keys: controlIdKeys(control), secLevel, threatIds });
    }
    for (const id of named) catalogsOf.set(id, [...(catalogsOf.get(id) ?? []), record]);
  }

  const index = new Map<string, TaggedControl[]>();
  for (const control of controlsById.values()) {
    for (const threatId of control.threatIds) {
      const list = index.get(threatId) ?? [];
      list.push({ keys: control.keys, secLevel: control.secLevel });
      index.set(threatId, list);
    }
  }
  return { controls: index, catalogs: catalogsOf };
}

/** Per control the SSP has to meet: is it met? What does not apply is not in it. */
export type MetControls = ReadonlyMap<string, boolean>;

export function metControls(record: StoredArtifact<SystemSecurityPlan>, own: SspRequirements | undefined, failed: FailedControls): MetControls {
  const met = new Map<string, boolean>();
  for (const requirement of record.artifact.controlImplementation?.implementedRequirements ?? []) {
    const { controlId } = requirement;
    const control = own?.resolve(controlId).control;
    if (own && !own.isRequired(controlId)) continue;
    const fails = failed(record.uuid, controlId);
    if (!fails && controlStatus(requirement, control) === 'not-applicable') continue;
    met.set(normalizeControlIdKey(control?.id ?? controlId), !fails && isMet(requirement, control));
  }
  for (const control of own?.missing ?? []) met.set(normalizeControlIdKey(control.id), false);
  return met;
}
