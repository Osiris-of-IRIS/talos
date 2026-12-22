/**
 * Where an SSP's system component came from (ADR-0063 §1). The component carries OSCAL's own link
 * `rel=imported-from` to a back-matter resource naming the component-definition by its document-ids,
 * so the reference resolves in any workspace and, before it is loaded, against the BSI library index
 * (ADR-0054). The provenance props (ADR-0023 §2) stay: they name the component, its snapshot and the
 * exact stored record; an SSP written before ADR-0063 has only them.
 *
 * Order: the exact record named by the provenance, then the link, then (no link) the provenance uuid
 * through the shared resolver. Pure.
 * Decision IDs: ADR-0063, ADR-0023, ADR-0054.
 */
import type { StoredArtifact } from './db';
import type { LibraryManifestEntry } from './libraryManifest';
import { getLibraryManifest } from './libraryManifest';
import { candidateFromRecord, resolveReference } from './referenceResolution';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { BackMatter } from '@/models/oscalBase';
import type { SystemComponent, SystemSecurityPlan } from '@/models/ssp';
import { TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';

export const COMPONENT_SOURCE_DECISION_IDS = ['ADR-0063', 'ADR-0023', 'ADR-0054'];

/** OSCAL's link relation: "the component-definition that originally defined the component". */
export const IMPORTED_FROM_REL = 'imported-from';

type CompDef = StoredArtifact<ComponentDefinition>;

export interface ComponentProvenance {
  componentDefinitionUuid: string;
  componentUuid: string;
  snapshot: string;
}

/** The provenance props written on import (ADR-0023 §2), if all are present. */
export function getComponentProvenance(sc: SystemComponent): ComponentProvenance | undefined {
  const componentDefinitionUuid = getTalosProp(sc.props, TALOS_PROP.sourceComponentDefinitionUuid);
  const componentUuid = getTalosProp(sc.props, TALOS_PROP.sourceComponentUuid);
  const snapshot = getTalosProp(sc.props, TALOS_PROP.sourceSnapshot);
  if (!componentDefinitionUuid || !componentUuid || !snapshot) return undefined;
  return { componentDefinitionUuid, componentUuid, snapshot };
}

/** The component-definition's uuid alone: enough to find it, even without the other two props. */
const provenanceSource = (sc: SystemComponent): string | undefined =>
  getTalosProp(sc.props, TALOS_PROP.sourceComponentDefinitionUuid);

export type ComponentSourceResolution =
  | { status: 'workspace'; record: CompDef }
  /** Not in the workspace, but in the BSI library: offer the import. */
  | { status: 'library'; entry: LibraryManifestEntry }
  /** Several stored versions match: the user chooses. */
  | { status: 'ambiguous' }
  | { status: 'external'; url: string }
  | { status: 'unresolved' };

/** The reference as written: the `imported-from` link, else the provenance's uuid. */
export function componentSourceHref(sc: SystemComponent): string | undefined {
  const link = sc.links?.find((l) => l.rel === IMPORTED_FROM_REL)?.href?.trim();
  if (link) return link;
  const source = provenanceSource(sc);
  return source ? `#${source}` : undefined;
}

/** Undefined when the component was not imported. */
export function resolveComponentSource(
  sc: SystemComponent,
  backMatter: BackMatter | undefined,
  componentDefinitions: readonly CompDef[],
): ComponentSourceResolution | undefined {
  const href = componentSourceHref(sc);
  if (!href) return undefined;
  const exact = componentDefinitions.find((r) => r.uuid === provenanceSource(sc));
  if (exact) return { status: 'workspace', record: exact };
  const r = resolveReference(
    { href, backMatter },
    {
      targetTypes: ['componentDefinition'],
      candidates: componentDefinitions.map((c) => candidateFromRecord(c)),
      library: getLibraryManifest().entries,
    },
  );
  if (r.status === 'resolved') {
    return r.match.kind === 'workspace'
      ? { status: 'workspace', record: r.match.value }
      : { status: 'library', entry: r.match.entry };
  }
  if (r.status === 'external') return { status: 'external', url: r.url };
  return { status: r.status };
}

/** The stored component-definition a component came from, if it is in the workspace. */
export function componentSourceRecord(
  sc: SystemComponent,
  backMatter: BackMatter | undefined,
  componentDefinitions: readonly CompDef[],
): CompDef | undefined {
  const r = resolveComponentSource(sc, backMatter, componentDefinitions);
  return r?.status === 'workspace' ? r.record : undefined;
}

/** One key per source component-definition, comparable across SSPs: the stored record's uuid, else
 * the uuid the provenance names. */
export function componentSourceKey(
  sc: SystemComponent,
  backMatter: BackMatter | undefined,
  componentDefinitions: readonly CompDef[],
): string | undefined {
  return (
    componentSourceRecord(sc, backMatter, componentDefinitions)?.uuid ?? provenanceSource(sc)
  );
}

/** One component-definition an SSP uses, with the components taken from it. */
export interface ComponentDefinitionReference {
  href: string;
  title: string;
  components: SystemComponent[];
  resolution: ComponentSourceResolution;
}

/** Every component-definition the SSP's components were imported from, in document order. */
export function componentDefinitionReferences(
  ssp: Pick<SystemSecurityPlan, 'systemImplementation' | 'backMatter'>,
  componentDefinitions: readonly CompDef[],
): ComponentDefinitionReference[] {
  const byKey = new Map<string, ComponentDefinitionReference>();
  for (const sc of ssp.systemImplementation?.components ?? []) {
    const resolution = resolveComponentSource(sc, ssp.backMatter, componentDefinitions);
    if (!resolution) continue;
    const href = componentSourceHref(sc)!;
    const key =
      resolution.status === 'workspace'
        ? resolution.record.uuid
        : resolution.status === 'library'
          ? resolution.entry.path
          : href;
    const known = byKey.get(key);
    if (known) {
      known.components.push(sc);
      continue;
    }
    const resource = ssp.backMatter?.resources?.find((r) => `#${r.uuid}` === href);
    const title =
      resolution.status === 'workspace'
        ? resolution.record.artifact.metadata.title
        : (resource?.title ?? (resolution.status === 'library' ? resolution.entry.title : href));
    byKey.set(key, { href, title, components: [sc], resolution });
  }
  return [...byKey.values()];
}

/**
 * Remember what the user resolved a reference to (ADR-0054 §3), on `draft` (mutated): `bind` updates
 * the back-matter resource and returns the href; every component of the reference then links to it.
 * `target` also becomes the provenance's record, which settles a choice between stored versions of one
 * document (they share their document-ids).
 */
export function bindComponentSource(
  draft: SystemSecurityPlan,
  reference: ComponentDefinitionReference,
  bind: (doc: { backMatter?: BackMatter }) => string,
  target?: { uuid: string },
): void {
  const href = bind(draft);
  const uuids = new Set(reference.components.map((c) => c.uuid));
  for (const sc of draft.systemImplementation.components) {
    if (!uuids.has(sc.uuid)) continue;
    const old = sc.links?.find((l) => l.rel === IMPORTED_FROM_REL);
    const fragment = old?.resourceFragment ?? getComponentProvenance(sc)?.componentUuid;
    sc.links = [
      ...(sc.links ?? []).filter((l) => l !== old),
      { href, rel: IMPORTED_FROM_REL, ...(fragment ? { resourceFragment: fragment } : {}) },
    ];
    if (target && provenanceSource(sc)) {
      sc.props = withTalosProp(sc.props, TALOS_PROP.sourceComponentDefinitionUuid, target.uuid);
    }
  }
}
