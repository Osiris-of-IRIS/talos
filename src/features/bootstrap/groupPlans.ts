/**
 * SSP groups the bootstrap assistant makes (ADR-0087): which ones an SSP belongs to, and how a run fills them without undoing
 * what the user decided. A group is known by its key, from which its uuid is computed: the same group is the same in every run
 * and in every workspace. Decision IDs: ADR-0087, ADR-0037, ADR-0053.
 */
import { ensureSspGroups } from '@/data/sspGroupRepository';
import { parseCommaList } from '@/data/commaList';
import { getSspGroupIds, setSspGroupIds } from '@/data/sspGroupMembership';
import { ancestorChain } from '@/data/targetObjectHierarchy';
import type { AssetType } from '@/models/asset';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import { TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';

/** A group a run needs. In a list each one lies within the one before it. */
export interface PlannedGroup {
  key: string;
  title: string;
}

const within = (parent: PlannedGroup, type: AssetType): PlannedGroup[] => [parent, { key: `${parent.key}/type:${type.uuid}`, title: type.title }];

/** BSI-style: the root of the asset's category ("IT-Systeme"), and its asset type within it. */
export function bsiGroups(type: AssetType, category: TargetObjectCategory, byUuid: Map<string, TargetObjectCategory>): PlannedGroup[] {
  const root = byUuid.get(ancestorChain(category.uuid, byUuid).at(-1)!) ?? category;
  return within({ key: `category:${root.uuid}`, title: root.title }, type);
}

/** NIST-style: the baseline profile, and the asset type within it. */
export function nistGroups(type: AssetType, profile: { uuid: string; title: string }): PlannedGroup[] {
  return within({ key: `profile:${profile.uuid}`, title: profile.title }, type);
}

/** The uuid (RFC 9562, version 5) of a group's key. */
export async function groupUuid(key: string): Promise<string> {
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${NAMESPACE}${key}`))).slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
const NAMESPACE = 'talos-ssp-group:';

/** The groups of the given lists, each once, with uuid and parent. */
export async function groupsOf(paths: readonly (readonly PlannedGroup[])[]): Promise<Map<string, SspGroup>> {
  const groups = new Map<string, SspGroup>();
  for (const path of paths) {
    let parent: SspGroup | undefined;
    for (const { key, title } of path) {
      const group: SspGroup = groups.get(key) ?? { uuid: await groupUuid(key), title, ...(parent ? { parentGroupUuid: parent.uuid } : {}) };
      groups.set(key, group);
      parent = group;
    }
  }
  return groups;
}

/** Stores the groups that are missing; one that exists keeps its name and place. Returns all of them by key. */
export async function createPlannedGroups(paths: readonly (readonly PlannedGroup[])[]): Promise<{ byKey: Map<string, SspGroup>; created: number }> {
  const byKey = await groupsOf(paths);
  return { byKey, created: await ensureSspGroups([...byKey.values()]) };
}

/**
 * Put the SSP in `planned` (mutates its metadata). It leaves groups that an earlier run chose and this one does not; it stays in
 * every group the user chose, and out of those the user took it out of.
 */
export function joinPlannedGroups(ssp: SystemSecurityPlan, planned: readonly string[]): void {
  const earlier = parseCommaList(getTalosProp(ssp.metadata.props, TALOS_PROP.bootstrapGroups) ?? '');
  const current = getSspGroupIds(ssp);
  const kept = current.filter((id) => planned.includes(id) || !earlier.includes(id));
  const joined = planned.filter((id) => !current.includes(id) && !earlier.includes(id));
  setSspGroupIds(ssp, [...kept, ...joined]);
  ssp.metadata.props = withTalosProp(ssp.metadata.props, TALOS_PROP.bootstrapGroups, planned.join(', '));
}
