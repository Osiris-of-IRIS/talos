/**
 * What the starchart shows (ADR-0075 §2): documents as galaxies, their top-level groups as clusters,
 * controls as stars, and the relationships between them — `related` and `required` links within a document,
 * mapped controls between documents. Which control is meant follows ADR-0073 §1 through `resolveMappings`.
 * O(controls + links + mapped items). Pure. Decision IDs: ADR-0075, ADR-0073, ADR-0071.
 */
import { uniqueCatalogControlEntries, normalizeControlIdKey, type CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { getLibraryManifest } from '@/data/libraryManifest';
import { controlKeys, isUuidKey, mappedTypes, resolveMappings, type MappedItem, type MappingSide } from '@/data/mappingResolution';
import { practiceFocus } from '@/data/practices';
import { resolveReference } from '@/data/referenceResolution';
import type { Catalog, CatalogGroup } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { MappingCollection, MappingResource } from '@/models/mappingCollection';
import type { PracticeFocus } from '@/models/practice';
import type { BackMatter } from '@/models/oscalBase';
import { getReadableId } from '@/models/readableId';

/** `equal` covers equal-to and equivalent-to; `other` is a relationship OSCAL does not name. */
export const MAPPING_KINDS = ['equal', 'subset', 'superset', 'intersects', 'other'] as const;
export const LINK_KINDS = ['related', 'required'] as const;
export type EdgeKind = (typeof MAPPING_KINDS)[number] | (typeof LINK_KINDS)[number];

export interface Star {
  galaxy: number;
  /** -1: in no group. */
  cluster: number;
  id: string;
  name: string;
  title: string;
  /** Absent if only a mapping names it. */
  control?: Control;
}
export interface Edge {
  a: number;
  b: number;
  kind: EdgeKind;
  /** As written in the mapping. */
  relationship?: string;
  /** The mapping collection's uuid. */
  mapping?: string;
}
export interface Cluster {
  galaxy: number;
  name: string;
  title: string;
  /** If it is one of BSI's practices (ADR-0080). */
  focus?: PracticeFocus;
  stars: number[];
}
export interface Galaxy {
  id: string;
  title: string;
  /** `unknown`: not in the workspace, only the controls a mapping names. */
  kind: 'catalog' | 'profile' | 'unknown';
  stars: number[];
  clusters: number[];
  /** With the controls that are left out because they have no relationship. */
  total: number;
}
export interface StarGraph {
  galaxies: Galaxy[];
  clusters: Cluster[];
  stars: Star[];
  edges: Edge[];
  /** Per star: the indices of its edges. */
  edgesOf: number[][];
  /** Mapped pairs without a line: a mapped statement, or a control that cannot be found for certain. */
  notShown: number;
}

export interface StarGraphInput {
  index: CatalogIndex;
  /** For the groups; the controls come from the index. */
  catalogs: readonly StoredArtifact<Catalog>[];
  mappings: readonly StoredArtifact<MappingCollection>[];
  /** The catalogs and profiles to show. */
  documents: ReadonlySet<string>;
  /** Also the controls without any relationship. */
  unrelated: boolean;
}

const KIND_OF: Record<string, EdgeKind> = {
  'equal-to': 'equal',
  'equivalent-to': 'equal',
  'subset-of': 'subset',
  'superset-of': 'superset',
  'intersects-with': 'intersects',
};

/** A document the workspace does not have: its title in the BSI library, else its file name made readable. */
function missingName(name: string, resource: MappingResource | undefined, backMatter: BackMatter | undefined): string {
  const found = resolveReference(
    { href: resource?.href, backMatter },
    { targetTypes: mappedTypes(resource), candidates: [], library: getLibraryManifest().entries },
  );
  if (found.status === 'resolved' && found.match.kind === 'library') return found.match.entry.documentTitle ?? found.match.entry.title;
  const file = /([^/]+)\.json$/i.exec(name)?.[1];
  return file ? file.replace(/[-_](resolved[-_])?(catalog|profile)$/i, '').replace(/[-_]+/g, ' ') : name;
}

const resolved = (mappings: StarGraphInput['mappings'], index: CatalogIndex) =>
  mappings.flatMap(({ uuid, artifact }) =>
    resolveMappings(artifact, index).map((m) => {
      const named = (side: MappingSide, resource: MappingResource | undefined): MappingSide =>
        side.uuid ? side : { ...side, name: missingName(side.name, resource, artifact.backMatter) };
      return { uuid, rows: m.rows, unmappedSources: m.unmappedSources, unmappedTargets: m.unmappedTargets, source: named(m.source, m.mapping.sourceResource), target: named(m.target, m.mapping.targetResource) };
    }),
  );

/** What to show for a selection of mappings: the documents they name, else the catalog that has most of the controls. */
export function defaultDocuments(index: CatalogIndex, mappings: StarGraphInput['mappings']): string[] {
  const documents = new Set<string>();
  for (const m of resolved(mappings, index)) {
    for (const [side, items] of [
      [m.source, m.rows.flatMap((r) => r.sources)],
      [m.target, m.rows.flatMap((r) => r.targets)],
    ] as const) {
      if (side.uuid) documents.add(side.uuid);
      else {
        const has = (c: (typeof index.catalogs)[number]) =>
          items.filter(({ key }) => key && isUuidKey(key) && c.controlsById.has(key)).length;
        const [best] = index.catalogs.map((c) => ({ uuid: c.uuid, n: has(c) })).sort((a, b) => b.n - a.n);
        if (best && best.n > 0) documents.add(best.uuid);
      }
    }
  }
  return [...documents];
}

interface GroupOf {
  key: string;
  name: string;
  title: string;
  focus?: PracticeFocus;
}

/** Control id → its top-level group; a single group around everything else is skipped. First catalog wins. */
function groupsOfControls(catalogs: StarGraphInput['catalogs']): Map<string, GroupOf> {
  const groups = new Map<string, GroupOf>();
  for (const { uuid, artifact } of catalogs) {
    let top: CatalogGroup[] = artifact.groups ?? [];
    while (top.length === 1 && !top[0]!.controls?.length && top[0]!.groups?.length) top = top[0]!.groups;
    top.forEach((group, i) => {
      const of = { key: `${uuid}/${i}`, name: getReadableId(group) ?? '', title: group.title, focus: practiceFocus(group) };
      const add = (controls: Control[] | undefined) =>
        controls?.forEach((c) => {
          if (!groups.has(c.id)) groups.set(c.id, of);
          add(c.controls);
        });
      const walk = (g: CatalogGroup) => {
        add(g.controls);
        g.groups?.forEach(walk);
      };
      walk(group);
    });
  }
  return groups;
}

export function buildStarGraph({ index, catalogs, mappings, documents, unrelated }: StarGraphInput): StarGraph {
  const graph: StarGraph = { galaxies: [], clusters: [], stars: [], edges: [], edgesOf: [], notShown: 0 };
  /** Per galaxy: control key → star. */
  const starsByKey: Map<string, number>[] = [];
  const galaxyOf = new Map<string, number>();

  const addGalaxy = (id: string, title: string, kind: Galaxy['kind']) => {
    galaxyOf.set(id, graph.galaxies.length);
    starsByKey.push(new Map());
    return graph.galaxies.push({ id, title, kind, stars: [], clusters: [], total: 0 }) - 1;
  };
  const addStar = (star: Star, keys: readonly string[]) => {
    const n = graph.stars.push(star) - 1;
    graph.edgesOf.push([]);
    graph.galaxies[star.galaxy]!.stars.push(n);
    if (star.cluster >= 0) graph.clusters[star.cluster]!.stars.push(n);
    for (const key of keys) if (!starsByKey[star.galaxy]!.has(key)) starsByKey[star.galaxy]!.set(key, n);
  };
  const addEdge = (edge: Edge) => {
    const n = graph.edges.push(edge) - 1;
    graph.edgesOf[edge.a]!.push(n);
    if (edge.b !== edge.a) graph.edgesOf[edge.b]!.push(n);
  };

  const groups = groupsOfControls(catalogs);
  const sources = [
    ...index.catalogs.map((c) => ({ ...c, kind: 'catalog' as const })),
    ...index.profiles.map((p) => ({ ...p, kind: 'profile' as const })),
  ].filter((s) => documents.has(s.uuid));
  for (const source of sources) {
    const galaxy = addGalaxy(source.uuid, source.title, source.kind);
    const clusterOf = new Map<string, number>();
    for (const [id, control] of uniqueCatalogControlEntries(source.controlsById)) {
      const group = groups.get(id);
      let cluster = -1;
      if (group) {
        cluster = clusterOf.get(group.key) ?? graph.clusters.push({ galaxy, name: group.name, title: group.title, ...(group.focus ? { focus: group.focus } : {}), stars: [] }) - 1;
        if (!clusterOf.has(group.key)) graph.galaxies[galaxy]!.clusters.push(cluster);
        clusterOf.set(group.key, cluster);
      }
      addStar({ galaxy, cluster, id, name: getReadableId(control), title: control.title, control }, controlKeys(control));
    }
    addLinks(graph, galaxy, starsByKey[galaxy]!, addEdge);
  }

  const all = resolved(mappings, index);
  // Documents nobody has: the controls the mappings name, in the order of their names.
  const missing = new Map<string, Map<string, MappedItem>>();
  for (const m of all) {
    for (const [side, mapped, unmapped] of [
      [m.source, m.rows.flatMap((r) => r.sources), m.unmappedSources],
      [m.target, m.rows.flatMap((r) => r.targets), m.unmappedTargets],
    ] as const) {
      if (side.uuid) continue;
      // If another document has its controls, those without a counterpart are there already.
      const items = mapped.some((i) => i.control) ? mapped : [...mapped, ...unmapped];
      const items_ = missing.get(side.name) ?? new Map<string, MappedItem>();
      missing.set(side.name, items_);
      for (const i of items) if (i.key && !i.control && !items_.has(i.key)) items_.set(i.key, i);
    }
  }
  for (const [title, items] of missing) {
    if (items.size === 0) continue;
    const galaxy = addGalaxy(unknownId(title), title, 'unknown');
    for (const [key, i] of [...items].sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      addStar({ galaxy, cluster: -1, id: i.idRef, name: i.name, title: '' }, [key]);
    }
  }

  /** The star of a mapped item: in the document the mapping names, else in the first one shown that has it. */
  const starOf = (item: MappedItem, side: MappingSide): number | undefined => {
    // A label may have moved to another control (ADR-0073 §1): no line on that ground alone.
    if (!item.key || item.foundBy === 'label') return undefined;
    const named = galaxyOf.get(side.uuid ?? unknownId(side.name));
    if (named !== undefined) {
      const keys = [...(item.control ? controlKeys(item.control) : []), item.key];
      for (const key of keys) {
        const star = starsByKey[named]!.get(key);
        if (star !== undefined) return star;
      }
    }
    if (!isUuidKey(item.key)) return undefined;
    return starsByKey.find((stars) => stars.has(item.key!))?.get(item.key);
  };
  const isGone = (item: MappedItem, side: MappingSide) =>
    !item.key || item.foundBy === 'label' || (!!side.uuid && !item.control);

  for (const m of all) {
    for (const row of m.rows) {
      if (row.relationship === 'no-relationship') continue;
      for (const source of row.sources) {
        for (const target of row.targets) {
          const a = starOf(source, m.source);
          const b = starOf(target, m.target);
          if (a !== undefined && b !== undefined) {
            addEdge({ a, b, kind: KIND_OF[row.relationship] ?? 'other', relationship: row.relationship, mapping: m.uuid });
          } else if (isGone(source, m.source) || isGone(target, m.target)) graph.notShown++;
        }
      }
    }
  }
  for (const galaxy of graph.galaxies) galaxy.total = galaxy.stars.length;
  return unrelated ? graph : relatedOnly(graph);
}

/** Without the controls that have no relationship; a document of the workspace without any keeps
 * its controls, or it would vanish. */
function relatedOnly(graph: StarGraph): StarGraph {
  const bare = graph.galaxies.map((g) => g.stars.every((s) => graph.edgesOf[s]!.length === 0));
  const keptGalaxies = graph.galaxies.flatMap((g, i) => (g.kind === 'unknown' && bare[i] ? [] : [i]));
  const newGalaxy = new Map(keptGalaxies.map((g, i) => [g, i]));
  const kept = graph.stars.flatMap((star, s) => (graph.edgesOf[s]!.length > 0 || (bare[star.galaxy] && newGalaxy.has(star.galaxy)) ? [s] : []));
  const newStar = new Map(kept.map((s, i) => [s, i]));
  const renumber = (stars: readonly number[]) => stars.flatMap((s) => newStar.get(s) ?? []);
  const keptClusters = graph.clusters.flatMap((c, i) => (c.stars.some((s) => newStar.has(s)) ? [i] : []));
  const newCluster = new Map(keptClusters.map((c, i) => [c, i]));
  return {
    galaxies: keptGalaxies.map((i) => graph.galaxies[i]!).map((g) => ({ ...g, stars: renumber(g.stars), clusters: g.clusters.flatMap((c) => newCluster.get(c) ?? []) })),
    clusters: keptClusters.map((c) => ({ ...graph.clusters[c]!, galaxy: newGalaxy.get(graph.clusters[c]!.galaxy)!, stars: renumber(graph.clusters[c]!.stars) })),
    stars: kept.map((s) => ({ ...graph.stars[s]!, galaxy: newGalaxy.get(graph.stars[s]!.galaxy)!, cluster: newCluster.get(graph.stars[s]!.cluster) ?? -1 })),
    edges: graph.edges.map((e) => ({ ...e, a: newStar.get(e.a)!, b: newStar.get(e.b)! })),
    edgesOf: kept.map((s) => graph.edgesOf[s]!),
    notShown: graph.notShown,
  };
}

const unknownId = (title: string) => `unknown:${title}`;

/** `related` has no direction and counts once; `required` points to the required control. */
function addLinks(graph: StarGraph, galaxy: number, byKey: ReadonlyMap<string, number>, addEdge: (edge: Edge) => void) {
  const known = new Set<string>();
  for (const a of graph.galaxies[galaxy]!.stars) {
    for (const { rel, href } of graph.stars[a]!.control?.links ?? []) {
      const kind = LINK_KINDS.find((k) => k === rel);
      const b = kind && href?.startsWith('#') ? byKey.get(normalizeControlIdKey(href.slice(1))) : undefined;
      if (!kind || b === undefined || b === a) continue;
      const key = kind === 'related' ? `${Math.min(a, b)}-${Math.max(a, b)}` : `${a}>${b}`;
      if (known.has(key)) continue;
      known.add(key);
      addEdge({ a, b, kind });
    }
  }
}

export interface StarRelation {
  star: number;
  edge: Edge;
  /** This star is the edge's start: it is the subset, it requires the other. */
  outgoing: boolean;
}

/** Everything a star is related to, shown as a line or not. */
export const relationsOf = (graph: StarGraph, star: number): StarRelation[] =>
  graph.edgesOf[star]!.map((n) => {
    const edge = graph.edges[n]!;
    const outgoing = edge.a === star;
    return { star: outgoing ? edge.b : edge.a, edge, outgoing };
  });
