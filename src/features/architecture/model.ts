/**
 * The organization as a drawing (ADR-0091): assets as a tree of places, systems and applications, with the connections between
 * them and the state of their SSPs. Pure. Linear in assets and relations, except for an application on many systems, which
 * stands on each. Decision IDs: ADR-0091, ADR-0076.
 */
import type { AssetKind } from '@/data/assetKinds';
import type { SspPosture } from '@/features/dashboard/posture';
import { relatedIds, type Asset, type AssetRelation } from '@/models/asset';
import type { SystemSecurityPlan } from '@/models/ssp';
import { parseCommaList } from '@/data/commaList';

export interface ArchitectureNode {
  asset: Asset;
  kind: AssetKind;
  /** Where it stands: what it runs on, else the place it is in. */
  parents: string[];
  children: string[];
  connectedTo: string[];
  usedBy: string[];
  uses: string[];
  informationTypes: string[];
}
export interface TreeNode {
  /** An asset id, or `place:…` for a location that is only a text. */
  id: string;
  title: string;
  children: TreeNode[];
}
export interface Architecture {
  nodes: Map<string, ArchitectureNode>;
  sites: TreeNode[];
  /** What is in no place, by kind. */
  elsewhere: { kind: AssetKind; nodes: TreeNode[] }[];
  /** Each pair once. */
  connections: [string, string][];
}

/** Order of the kinds that are in no place: who uses, how they are connected, who helps, the rest. */
const ELSEWHERE: AssetKind[] = ['people', 'network', 'service', 'system', 'application', 'information', 'other'];
/** Within a place: rooms first, then what is in it. */
const RANK: Record<AssetKind, number> = { site: 0, network: 1, system: 2, application: 3, people: 4, service: 5, information: 6, other: 7 };

export function buildArchitecture(assets: readonly Asset[], kindOf: (asset: Asset) => AssetKind): Architecture {
  const nodes = new Map<string, ArchitectureNode>(
    assets.map((asset) => [
      asset.assetId,
      { asset, kind: kindOf(asset), parents: [], children: [], connectedTo: [], usedBy: [], uses: [], informationTypes: parseCommaList(asset.informationTypes) },
    ]),
  );
  const others = (asset: Asset, relation: AssetRelation) => [...new Set(relatedIds(asset, relation))].filter((id) => id !== asset.assetId && nodes.has(id));
  const connections = new Map<string, [string, string]>();
  for (const [id, node] of nodes) {
    const hosts = others(node.asset, 'runsOn');
    node.parents = hosts.length > 0 ? hosts : others(node.asset, 'locatedIn').slice(0, 1);
    for (const parent of node.parents) nodes.get(parent)!.children.push(id);
    node.usedBy = others(node.asset, 'usedBy');
    for (const user of node.usedBy) nodes.get(user)!.uses.push(id);
    for (const other of others(node.asset, 'connectedTo')) {
      const pair = [id, other].sort().join('\u0000');
      if (!connections.has(pair)) connections.set(pair, [id, other]);
    }
  }
  for (const [a, b] of connections.values()) {
    nodes.get(a)!.connectedTo.push(b);
    nodes.get(b)!.connectedTo.push(a);
  }

  const placed = new Set<string>();
  const byPlace = (a: string, b: string) => RANK[nodes.get(a)!.kind] - RANK[nodes.get(b)!.kind] || nodes.get(a)!.asset.name.localeCompare(nodes.get(b)!.asset.name);
  const tree = (id: string, path: readonly string[] = []): TreeNode => {
    placed.add(id);
    const node = nodes.get(id)!;
    const inside = [...path, id];
    return { id, title: node.asset.name, children: node.children.filter((c) => !inside.includes(c)).sort(byPlace).map((c) => tree(c, inside)) };
  };
  const roots = [...nodes].filter(([, n]) => n.parents.length === 0).map(([id]) => tree(id));
  // Two that name each other have no root: one of them becomes it.
  for (const id of nodes.keys()) if (!placed.has(id)) roots.push(tree(id));

  const sites: TreeNode[] = [];
  const texts = new Map<string, TreeNode>();
  const rest = new Map<AssetKind, TreeNode[]>();
  for (const root of roots) {
    const { asset, kind } = nodes.get(root.id)!;
    const place = asset.physicalLocation?.trim();
    // Only for lists without relations: a text is no place one could describe.
    const locatable = kind === 'system' || kind === 'application' || kind === 'other' || (kind === 'network' && asset.connectedTo === undefined);
    if (kind === 'site') sites.push(root);
    else if (place && locatable) {
      const text = texts.get(place) ?? { id: `place:${place}`, title: place, children: [] };
      text.children.push(root);
      texts.set(place, text);
    } else rest.set(kind, [...(rest.get(kind) ?? []), root]);
  }
  const byTitle = (a: TreeNode, b: TreeNode) => a.title.localeCompare(b.title);
  return {
    nodes,
    sites: [...sites, ...texts.values()].sort(byTitle),
    elsewhere: ELSEWHERE.flatMap((kind) => (rest.has(kind) ? [{ kind, nodes: rest.get(kind)!.sort(byTitle) }] : [])),
    connections: [...connections.values()],
  };
}

/** Everything that stops when `id` does: what is in it or runs on it, all the way up, and who uses any of it. */
export function dependentsOf({ nodes }: Architecture, id: string): Set<string> {
  const found = new Set<string>();
  const queue = [id];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const node = nodes.get(next);
    for (const dependent of [...(node?.children ?? []), ...(node?.usedBy ?? [])]) {
      if (dependent === id || found.has(dependent)) continue;
      found.add(dependent);
      queue.push(dependent);
    }
  }
  return found;
}

/** The state of the SSP that describes each asset, by the `asset-id` of its inventory items. */
export function sspOfAssets(ssps: readonly { uuid: string; artifact: SystemSecurityPlan }[], postures: readonly SspPosture[]): Map<string, SspPosture> {
  const byUuid = new Map(postures.map((p) => [p.uuid, p]));
  const states = new Map<string, SspPosture>();
  for (const { uuid, artifact } of ssps) {
    const posture = byUuid.get(uuid);
    if (!posture) continue;
    for (const item of artifact.systemImplementation?.inventoryItems ?? []) {
      const id = item.props?.find((p) => p.name === 'asset-id')?.value;
      if (id && !states.has(id)) states.set(id, posture);
    }
  }
  return states;
}

export interface PlaceState {
  assets: number;
  /** Assets with an SSP. */
  planned: number;
  implemented: number;
  partly: number;
  total: number;
  assessed: number;
  required: number;
  open: number;
  overdue: number;
}

/** A place with everything in it; an application on several systems counts once. */
export function sumOf(tree: TreeNode, states: ReadonlyMap<string, SspPosture>): PlaceState {
  const ids = new Set<string>();
  const collect = (n: TreeNode) => {
    if (!n.id.startsWith('place:')) ids.add(n.id);
    n.children.forEach(collect);
  };
  collect(tree);
  const sum: PlaceState = { assets: ids.size, planned: 0, implemented: 0, partly: 0, total: 0, assessed: 0, required: 0, open: 0, overdue: 0 };
  const counted = new Set<string>();
  for (const id of ids) {
    const s = states.get(id);
    if (!s) continue;
    sum.planned++;
    if (counted.has(s.uuid)) continue; // one SSP for several assets
    counted.add(s.uuid);
    for (const key of ['implemented', 'partly', 'total', 'assessed', 'required', 'open', 'overdue'] as const) sum[key] += s[key];
  }
  return sum;
}

/** The assets that change when `id` gets these relations. A connection is said at one end: it is removed wherever it stands. */
export function withRelation(assets: readonly Asset[], id: string, relation: AssetRelation, targets: readonly string[]): Asset[] {
  const wanted = new Set(targets);
  const saidElsewhere = new Set(relation === 'connectedTo' ? assets.filter((a) => a.assetId !== id && relatedIds(a, relation).includes(id)).map((a) => a.assetId) : []);
  return assets.flatMap((asset) => {
    const before = relatedIds(asset, relation);
    let after = before;
    if (asset.assetId === id) after = targets.filter((t) => !saidElsewhere.has(t));
    else if (saidElsewhere.has(asset.assetId) && !wanted.has(asset.assetId)) after = before.filter((t) => t !== id);
    if (after.join() === before.join()) return [];
    return [{ ...asset, [relation]: after.length > 0 ? after.join(', ') : undefined }];
  });
}
