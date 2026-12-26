/**
 * SSP groups as a tree with their SSPs, and what a search leaves of it (ADR-0106 §5). An SSP can be in a group and in one within it
 * (ADR-0087): it is listed in the innermost only, and counts once. Pure. Decision IDs: ADR-0106, ADR-0037, ADR-0087.
 */
import type { SspGroup } from '@/models/sspGroup';
import { inTreeOrder } from './sspGroupHierarchy';

export interface GroupMember {
  uuid: string;
  title: string;
  groupUuids: readonly string[];
}
export interface GroupNode {
  group: SspGroup;
  children: GroupNode[];
  /** In this group and in none within it. */
  ssps: GroupMember[];
  /** Different SSPs in it and the groups within it. */
  total: number;
}

export function groupTree(groups: readonly SspGroup[], members: readonly GroupMember[]): GroupNode[] {
  const nodes = new Map(inTreeOrder(groups).map((group) => [group.uuid, { group, children: [], ssps: [], total: 0 } as GroupNode]));
  const roots: GroupNode[] = [];
  const placed = new Set<string>();
  // Parents come before their groups; one that does not is part of a malformed cycle and stands on top.
  for (const [uuid, node] of nodes) {
    const parent = placed.has(node.group.parentGroupUuid ?? '') ? nodes.get(node.group.parentGroupUuid!) : undefined;
    (parent?.children ?? roots).push(node);
    placed.add(uuid);
  }
  const membersOf = new Map<string, GroupMember[]>();
  for (const member of members) for (const uuid of new Set(member.groupUuids)) membersOf.set(uuid, [...(membersOf.get(uuid) ?? []), member]);
  /** The SSPs in a group and within it. */
  const fill = (node: GroupNode): Set<GroupMember> => {
    const within = new Set(node.children.flatMap((c) => [...fill(c)]));
    node.ssps = (membersOf.get(node.group.uuid) ?? []).filter((m) => !within.has(m));
    for (const m of node.ssps) within.add(m);
    node.total = within.size;
    return within;
  };
  roots.forEach(fill);
  return roots;
}

export interface GroupFilter {
  text: string;
  withoutSsps: boolean;
}

/** What fits and the way to it. `open`: groups with a hit in them. A group that fits itself keeps all it has. */
export function filterGroupTree(tree: readonly GroupNode[], { text, withoutSsps }: GroupFilter): { nodes: readonly GroupNode[]; open: Set<string> } {
  const wanted = text.trim().toLowerCase();
  const open = new Set<string>();
  if (!wanted && !withoutSsps) return { nodes: tree, open };
  const fits = (title: string) => title.toLowerCase().includes(wanted);
  const visit = (node: GroupNode): GroupNode[] => {
    const children = node.children.flatMap(visit);
    const ssps = withoutSsps ? [] : node.ssps.filter((s) => fits(s.title));
    const self = fits(node.group.title) && (!withoutSsps || node.total === 0);
    if (children.length > 0 || ssps.length > 0) open.add(node.group.uuid);
    if (self) return [node];
    return children.length > 0 || ssps.length > 0 ? [{ ...node, children, ssps }] : [];
  };
  return { nodes: tree.flatMap(visit), open };
}

/** Every group of a tree that has something in it. */
export const openable = (nodes: readonly GroupNode[]): string[] => nodes.flatMap((n) => (n.children.length + n.ssps.length > 0 ? [n.group.uuid, ...openable(n.children)] : []));
