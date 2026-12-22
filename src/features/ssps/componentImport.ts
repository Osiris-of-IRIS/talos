/**
 * SSP system-implementation components are imported (copied) from workspace component-definitions
 * rather than authored from scratch, and by-components carry OSCAL's native `implementation-status`
 * field (state + optional remarks). Decision IDs: ADR-0003, ADR-0011 (Δ staleness symbol),
 * ADR-0023, ADR-0044, ADR-0063.
 *
 * Provenance + a content-hash "snapshot" are stored as TALOS-namespaced `props[]` on the imported
 * SystemComponent (ADR-0044; no model-shape changes, so round-trip fidelity to real OSCAL tooling
 * is preserved). `componentStaleness` recomputes the hash of the *current* source component and
 * compares it against the stored snapshot to detect drift since import. Which component-definition a
 * component came from is resolved by `src/data/componentSource.ts` (ADR-0063).
 */
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import type { SystemComponent, SystemSecurityPlan, ByComponent } from '@/models/ssp';
import type { BackMatter, Prop } from '@/models/oscalBase';
import { documentIdKey } from '@/models/artifactIdentity';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';
import { portableTargetFor } from '@/data/portableExport';
import {
  IMPORTED_FROM_REL,
  componentSourceRecord,
  getComponentProvenance,
} from '@/data/componentSource';

export { getComponentProvenance, type ComponentProvenance } from '@/data/componentSource';

export type ComponentStaleness = 'fresh' | 'stale' | 'missing' | 'not-imported';

export const IMPLEMENTATION_STATUS_VALUES = [
  'planned',
  'implemented',
  'partial',
  'alternative',
  'not-applicable',
] as const;
export type ImplementationStatus = (typeof IMPLEMENTATION_STATUS_VALUES)[number];

function fnv1a(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/** Deterministic content hash used to detect drift between an import and its live source. */
export function hashComponentContent(title: string, type: string, description: string): string {
  return fnv1a(JSON.stringify({ title, type, description }));
}

/** `props` with the three provenance props set (any earlier TALOS provenance replaced). */
function withProvenance(props: readonly Prop[] | undefined, cdUuid: string, componentUuid: string, snapshot: string): Prop[] {
  let next = withTalosProp(props, TALOS_PROP.sourceComponentDefinitionUuid, cdUuid);
  next = withTalosProp(next, TALOS_PROP.sourceComponentUuid, componentUuid);
  return withTalosProp(next, TALOS_PROP.sourceSnapshot, snapshot);
}

/** Import (copy) a component-definition's component into the SSP as a new SystemComponent. */
export function importComponentFromDefinition(
  componentDefinitionUuid: string,
  component: DefinedComponent,
): SystemComponent {
  return {
    uuid: globalThis.crypto.randomUUID(),
    type: component.type,
    title: component.title,
    description: component.description,
    status: { state: 'operational' },
    props: withProvenance(
      undefined,
      componentDefinitionUuid,
      component.uuid,
      hashComponentContent(component.title, component.type, component.description),
    ),
  };
}

/**
 * `ssp` with `component` of the stored component-definition `source` added: the copy, its provenance,
 * and an `imported-from` link to a back-matter resource naming `source` by its document-ids (plus the
 * library file, for BSI content), shared by every component taken from it (ADR-0063 §1). Pure.
 */
export function withComponentFromDefinition(
  ssp: SystemSecurityPlan,
  source: StoredArtifact<ComponentDefinition>,
  component: DefinedComponent,
): SystemSecurityPlan {
  const next = structuredClone(ssp);
  const { documentIds, rlink } = portableTargetFor(source);
  const keys = new Set([source.uuid, ...documentIds.map(documentIdKey)]);
  const resources = ((next.backMatter ??= {}).resources ??= []);
  let resource = resources.find((r) => r.documentIds?.some((d) => keys.has(documentIdKey(d))));
  if (!resource) {
    resource = {
      uuid: globalThis.crypto.randomUUID(),
      title: source.artifact.metadata.title,
      documentIds,
      ...(source.identity?.libraryPath && rlink ? { rlinks: [rlink] } : {}),
    };
    resources.push(resource);
  }
  next.systemImplementation.components.push({
    ...importComponentFromDefinition(source.uuid, component),
    links: [{ href: `#${resource.uuid}`, rel: IMPORTED_FROM_REL, resourceFragment: component.uuid }],
  });
  return next;
}

/** The source component itself, in the component-definition it came from, if the workspace has it. */
function sourceComponentOf(
  sc: SystemComponent,
  componentDefinitions: readonly StoredArtifact<ComponentDefinition>[],
  backMatter: BackMatter | undefined,
): DefinedComponent | undefined {
  const componentUuid = getComponentProvenance(sc)?.componentUuid;
  return componentSourceRecord(sc, backMatter, componentDefinitions)?.artifact.components?.find(
    (c) => c.uuid === componentUuid,
  );
}

/**
 * Compare an imported SystemComponent's stored snapshot against its live source in the workspace.
 * `not-imported`: no provenance props (never imported, e.g. hand-authored or from an uploaded SSP).
 * `missing`: the source component-definition, or the specific component within it, is gone.
 * `stale` / `fresh`: the source component's content hash differs from / matches the snapshot.
 */
export function componentStaleness(
  sc: SystemComponent,
  workspaceComponentDefinitions: StoredArtifact<ComponentDefinition>[],
  backMatter?: BackMatter,
): ComponentStaleness {
  const prov = getComponentProvenance(sc);
  if (!prov) return 'not-imported';
  const sourceComponent = sourceComponentOf(sc, workspaceComponentDefinitions, backMatter);
  if (!sourceComponent) return 'missing';
  const currentHash = hashComponentContent(
    sourceComponent.title,
    sourceComponent.type,
    sourceComponent.description,
  );
  return currentHash === prov.snapshot ? 'fresh' : 'stale';
}

/** Re-copy content from the (changed) source component and refresh the snapshot. Keeps uuid + status. */
export function refreshComponentFromSource(sc: SystemComponent, source: DefinedComponent): SystemComponent {
  const prov = getComponentProvenance(sc);
  return {
    ...sc,
    title: source.title,
    type: source.type,
    description: source.description,
    props: withProvenance(
      sc.props,
      prov?.componentDefinitionUuid ?? '',
      source.uuid,
      hashComponentContent(source.title, source.type, source.description),
    ),
  };
}

/**
 * Find the description of the source component's own implemented-requirement for `controlId`
 * (UI feedback item 3, ADR-0028) — used to prefill a by-component's description when the user
 * picks a component for a requirement, so the SSP doesn't start from a blank field when the
 * source component-definition already documents how it implements the same control. Only looks
 * within the *same* source component (not the whole component-definition, nor other components in
 * it); if that control-id appears under more than one of the component's own control-implementations,
 * the first match (document order) wins.
 */
export function findMatchingRequirementDescription(
  sc: SystemComponent,
  controlId: string,
  workspaceComponentDefinitions: StoredArtifact<ComponentDefinition>[],
  backMatter?: BackMatter,
): string | undefined {
  if (!controlId) return undefined;
  const sourceComponent = sourceComponentOf(sc, workspaceComponentDefinitions, backMatter);
  if (!sourceComponent) return undefined;
  for (const ci of sourceComponent.controlImplementations ?? []) {
    const match = ci.implementedRequirements.find((ir) => ir.controlId === controlId);
    if (match?.description) return match.description;
  }
  return undefined;
}

/** The by-component's native `implementation-status.state` (T-113, ADR-0044). Usually one of
 * IMPLEMENTATION_STATUS_VALUES; an uploaded document may carry another value (`allow-other`). */
export function getImplementationStatus(bc: ByComponent): string | undefined {
  return bc.implementationStatus?.state || undefined;
}

/** The by-component's `implementation-status.remarks` (PO Q2, 2026-12-07). */
export function getImplementationStatusRemarks(bc: ByComponent): string | undefined {
  return bc.implementationStatus?.remarks || undefined;
}

/** Without the field (OSCAL requires `state`, so a status without one is not kept). */
function withoutImplementationStatus(bc: ByComponent): ByComponent {
  const rest = { ...bc };
  delete rest.implementationStatus;
  return rest;
}

/**
 * Set the state, keeping existing remarks; `undefined` removes the whole field, remarks included
 * (OSCAL requires `state`).
 */
export function setImplementationStatus(bc: ByComponent, state: ImplementationStatus | undefined): ByComponent {
  if (!state) return withoutImplementationStatus(bc);
  return { ...bc, implementationStatus: { ...bc.implementationStatus, state } };
}

/** Set the remarks; blank removes them. Without a state nothing is stored (the UI disables the field). */
export function setImplementationStatusRemarks(bc: ByComponent, remarks: string): ByComponent {
  if (!bc.implementationStatus?.state) return bc;
  const status = { ...bc.implementationStatus };
  if (remarks.trim()) status.remarks = remarks;
  else delete status.remarks;
  return { ...bc, implementationStatus: status };
}
