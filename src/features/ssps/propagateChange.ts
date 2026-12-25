/**
 * "Apply a change to other SSPs" (T-512, ADR-0037, MVP Feedback "apply to group / all
 * features"). A propagation target is always one of the *source* SSP's own scopes — its asset
 * type (ADR-0031, bootstrap-only) or one of the groups it belongs to (`sspGroupMembership.ts`) —
 * never an arbitrary unrelated scope (human supervisor decision, matching the ticket's literal
 * "the same asset type"/"the same group" wording). A group scope is descendant-inclusive: it also
 * reaches every nested subgroup (`descendantChain`).
 *
 * Matching a control+component pair across SSPs keys on `controlId` plus the by-component's
 * originating `source-component-definition-uuid`/`source-component-uuid` provenance (ADR-0023) —
 * never the per-SSP `componentUuid`, which is freshly minted on every import and never equal
 * across two SSPs even for "the same" shared component. A target without the
 * link gets it after the preview has said so, with the component if that is missing too (ADR-0102 §2);
 * a target that lacks the control itself is skipped: what applies to a system is its baseline's matter.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import { descendantChain } from '@/data/sspGroupHierarchy';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import { getSspAssetType } from './sspAssetType';
import {
  getComponentProvenance,
  importComponentFromDefinition,
  withComponentFromDefinition,
} from './componentImport';
import { gateRecord } from '@/data/complianceCheck';
import { componentSourceKey, componentSourceRecord } from '@/data/componentSource';
import type { StoredArtifact } from '@/data/db';
import type { SspGroup } from '@/models/sspGroup';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import type { ImplementationStatusField, SystemComponent, SystemSecurityPlan } from '@/models/ssp';
import type { BackMatter } from '@/models/oscalBase';

const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

export interface PropagationScope {
  kind: 'assetType' | 'group';
  /** asset-type string value, or group uuid. */
  value: string;
  label: string;
}

/** Why a target was skipped; localized by the UI (`ssp_apply_skip_*`, ADR-0037 amendment 2026-12-12). */
export type PropagationSkipReason =
  | 'source-not-imported'
  | 'control-missing'
  | 'component-not-wired'
  | 'already-has-component'
  | 'already-the-same';

export interface PropagationResult {
  updated: string[];
  skipped: { title: string; reason: PropagationSkipReason }[];
}

/** Every scope the given SSP can propagate to right now. */
export function propagationScopesFor(ssp: SystemSecurityPlan, allGroups: SspGroup[]): PropagationScope[] {
  const scopes: PropagationScope[] = [];
  const assetType = getSspAssetType(ssp);
  if (assetType) scopes.push({ kind: 'assetType', value: assetType, label: assetType });
  const byUuid = new Map(allGroups.map((g) => [g.uuid, g]));
  for (const groupUuid of getSspGroupIds(ssp)) {
    const group = byUuid.get(groupUuid);
    if (group) scopes.push({ kind: 'group', value: group.uuid, label: group.title });
  }
  return scopes;
}

/** Every workspace SSP a scope reaches, excluding the source SSP itself. */
export function resolveScopeTargets(
  scope: PropagationScope,
  sourceUuid: string,
  allSsps: StoredArtifact<SystemSecurityPlan>[],
  allGroups: SspGroup[],
): StoredArtifact<SystemSecurityPlan>[] {
  const others = allSsps.filter((r) => r.uuid !== sourceUuid);
  if (scope.kind === 'assetType') {
    return others.filter((r) => getSspAssetType(r.artifact) === scope.value);
  }
  const reachableGroupUuids = new Set(descendantChain(scope.value, allGroups));
  return others.filter((r) => getSspGroupIds(r.artifact).some((g) => reachableGroupUuids.has(g)));
}

/** What "the same shared component" means across SSPs: the source component-definition as the
 * workspace resolves it (ADR-0063 — two SSPs may name it by different uuids) and the component in it. */
interface ComponentOrigin {
  source: string;
  componentUuid: string;
}

function originOf(
  sc: SystemComponent,
  ssp: Pick<SystemSecurityPlan, 'backMatter'>,
  componentDefinitions: readonly StoredArtifact<ComponentDefinition>[],
): ComponentOrigin | undefined {
  const source = componentSourceKey(sc, ssp.backMatter, componentDefinitions);
  const componentUuid = getComponentProvenance(sc)?.componentUuid;
  return source && componentUuid ? { source, componentUuid } : undefined;
}

const sameOrigin = (a: ComponentOrigin | undefined, b: ComponentOrigin): boolean =>
  !!a && a.source === b.source && a.componentUuid === b.componentUuid;

const loadComponentDefinitions = () =>
  ArtifactRepository.forType<ComponentDefinition>('componentDefinition').getAll();

interface ComponentSource {
  record: StoredArtifact<ComponentDefinition>;
  component: DefinedComponent;
}

/** Where the component comes from, if that may feed an SSP (gate G2c, ADR-0040): needed to add it to one. */
async function definitionOf(sc: SystemComponent, backMatter: BackMatter | undefined, componentDefinitions: readonly StoredArtifact<ComponentDefinition>[]): Promise<ComponentSource | undefined> {
  const record = componentSourceRecord(sc, backMatter, componentDefinitions);
  const component = record?.artifact.components?.find((c) => c.uuid === getComponentProvenance(sc)?.componentUuid);
  if (!record || !component || !(await gateRecord(record, 'ssp-component-import')).usable) return undefined;
  return { record, component };
}

/** What a by-component says, before and after. */
export interface PropagationChange {
  title: string;
  /** What it adds to the SSP: the link between control and component, or the component as well. */
  creates?: 'link' | 'component';
  before: { status: string | undefined; description: string };
  after: { status: string | undefined; description: string };
}
export interface PropagationPreview {
  changes: PropagationChange[];
  skipped: PropagationResult['skipped'];
}

interface Match extends PropagationChange {
  record: StoredArtifact<SystemSecurityPlan>;
  /** None yet when it has to be created. */
  byComponentUuid?: string;
  /** The component of this SSP to link, when it is there. */
  componentUuid?: string;
}

/**
 * The SSPs a change reaches: every target that has the control, linked to the same shared component or not yet. `sourceComponent` is the *source* SSP's own SystemComponent (used only for its provenance props — its uuid is
 * never compared directly, since a per-SSP componentUuid never matches across two documents); `sourceBackMatter` is that
 * SSP's back-matter, which its `imported-from` link points into. Targets are read again: the page may have loaded them long ago.
 */
async function matchesOf(
  sourceComponent: SystemComponent,
  controlId: string,
  status: ImplementationStatusField | undefined,
  description: string,
  targets: readonly StoredArtifact<SystemSecurityPlan>[],
  sourceBackMatter?: BackMatter,
): Promise<{ matches: Match[]; skipped: PropagationResult['skipped']; definition?: ComponentSource }> {
  const matches: Match[] = [];
  const skipped: PropagationResult['skipped'] = [];
  const componentDefinitions = await loadComponentDefinitions();
  const definition = await definitionOf(sourceComponent, sourceBackMatter, componentDefinitions);
  const origin = originOf(sourceComponent, { backMatter: sourceBackMatter }, componentDefinitions);
  for (const target of targets) {
    const record = (await repo().get(target.uuid)) ?? target;
    const { artifact } = record;
    const title = artifact.metadata.title;
    const skip = (reason: PropagationSkipReason) => skipped.push({ title, reason });
    if (!origin) {
      skip('source-not-imported');
      continue;
    }
    const ir = artifact.controlImplementation.implementedRequirements.find((r) => r.controlId === controlId);
    if (!ir) {
      skip('control-missing');
      continue;
    }
    const wired = new Set(
      artifact.systemImplementation.components.filter((c) => sameOrigin(originOf(c, artifact, componentDefinitions), origin)).map((c) => c.uuid),
    );
    const bc = (ir.byComponents ?? []).find((b) => wired.has(b.componentUuid));
    if (!bc && !definition) {
      skip('component-not-wired');
      continue;
    }
    if (!bc) {
      const [componentUuid] = wired;
      matches.push({ title, creates: componentUuid ? 'link' : 'component', before: { status: undefined, description: '' }, after: { status: status?.state, description }, record, componentUuid });
      continue;
    }
    const now = bc.implementationStatus;
    if (bc.description === description && (now?.state ?? '') === (status?.state ?? '') && (now?.remarks ?? '') === (status?.remarks ?? '')) {
      skip('already-the-same');
      continue;
    }
    matches.push({
      title,
      before: { status: now?.state, description: bc.description },
      after: { status: status?.state, description },
      record,
      byComponentUuid: bc.uuid,
    });
  }
  return { matches, skipped, definition };
}

/** What `propagateByComponentField` would change, for the question before it (ADR-0037 §5a). Writes nothing. */
export async function previewByComponentField(
  ...args: [SystemComponent, string, ImplementationStatusField | undefined, string, readonly StoredArtifact<SystemSecurityPlan>[], BackMatter?]
): Promise<PropagationPreview> {
  const { matches, skipped } = await matchesOf(...args);
  return { changes: matches.map(({ title, creates, before, after }) => ({ title, ...(creates ? { creates } : {}), before, after })), skipped };
}

/**
 * Propagate one by-component's native `implementation-status` (state and remarks, ADR-0044) + `description` to every SSP
 * `matchesOf` finds. Each gets an entry in its history with the text it had before.
 */
export async function propagateByComponentField(
  sourceComponent: SystemComponent,
  controlId: string,
  status: ImplementationStatusField | undefined,
  description: string,
  targets: readonly StoredArtifact<SystemSecurityPlan>[],
  sourceBackMatter?: BackMatter,
  /** For the history: the SSP the change comes from, and the control's readable name. */
  { sourceTitle = '', controlLabel = controlId }: { sourceTitle?: string; controlLabel?: string } = {},
): Promise<PropagationResult> {
  const { matches, skipped, definition } = await matchesOf(sourceComponent, controlId, status, description, targets, sourceBackMatter);
  for (const { record, byComponentUuid, componentUuid, creates, before, after } of matches) {
    const next = creates === 'component' ? withComponentFromDefinition(record.artifact, definition!.record, definition!.component) : structuredClone(record.artifact);
    if (creates) {
      const requirement = next.controlImplementation.implementedRequirements.find((r) => r.controlId === controlId)!;
      const linked = componentUuid ?? next.systemImplementation.components.at(-1)!.uuid;
      const created = { uuid: globalThis.crypto.randomUUID(), componentUuid: linked, description, ...(status?.state ? { implementationStatus: structuredClone(status) } : {}) };
      requirement.byComponents = [...(requirement.byComponents ?? []), created];
      const what = creates === 'component' ? 'component added and linked' : 'component linked';
      await repo().update(record.uuid, next, undefined, `Applied from "${sourceTitle}": ${controlLabel} (${sourceComponent.title}), ${what}.`);
      continue;
    }
    const bc = next.controlImplementation.implementedRequirements
      .filter((r) => r.controlId === controlId)
      .flatMap((r) => r.byComponents ?? [])
      .find((b) => b.uuid === byComponentUuid)!;
    bc.description = description;
    if (status?.state) bc.implementationStatus = structuredClone(status);
    else delete bc.implementationStatus;
    const what = [
      `${controlLabel} (${sourceComponent.title})`,
      ...(before.status === after.status ? [] : [`status ${before.status ?? 'none'} → ${after.status ?? 'none'}`]),
      ...(before.description === description ? [] : ['new description']),
    ].join(', ');
    const old = before.description.trim() && before.description !== description ? ` Before: ${before.description}` : '';
    await repo().update(record.uuid, next, undefined, `Applied from "${sourceTitle}": ${what}.${old}`);
  }
  return { updated: matches.map((m) => m.title), skipped };
}

/**
 * Propagate "import this component" to every target SSP that doesn't already have it (matched by
 * shared origin, not by re-checking title/type/description — a target may have since edited its
 * own copy). Mirrors `SystemImplementationEditor`'s single-SSP import button exactly — adds the
 * SystemComponent only, never auto-creates by-components (same as a manual single-SSP import).
 */
export async function propagateComponentImport(
  componentDefinitionUuid: string,
  component: DefinedComponent,
  targets: StoredArtifact<SystemSecurityPlan>[],
): Promise<PropagationResult> {
  const result: PropagationResult = { updated: [], skipped: [] };
  const componentDefinitions = await loadComponentDefinitions();
  const record = componentDefinitions.find((r) => r.uuid === componentDefinitionUuid);
  const origin = { source: componentDefinitionUuid, componentUuid: component.uuid };
  for (const loaded of targets) {
    const target = (await repo().get(loaded.uuid)) ?? loaded;
    const title = target.artifact.metadata.title;
    const alreadyHas = target.artifact.systemImplementation.components.some((c) =>
      sameOrigin(originOf(c, target.artifact, componentDefinitions), origin),
    );
    if (alreadyHas) {
      result.skipped.push({ title, reason: 'already-has-component' });
      continue;
    }
    let next: SystemSecurityPlan;
    if (record) next = withComponentFromDefinition(target.artifact, record, component);
    else {
      next = structuredClone(target.artifact);
      next.systemImplementation.components.push(importComponentFromDefinition(componentDefinitionUuid, component));
    }
    await repo().update(target.uuid, next);
    result.updated.push(title);
  }
  return result;
}
