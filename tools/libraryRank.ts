/**
 * How the BSI library's documents use each other, and the PageRank over it (ADR-0065 §3). Run by the index
 * generator only, through Vite (it uses the app's reference resolver, ADR-0064); never shipped.
 */
import type { LibraryManifestEntry } from '@/data/libraryManifest';
import { referencesOf } from '@/data/artifactReferences';
import { resolveReference } from '@/data/referenceResolution';
import { parseOscalDocument, toAppModel } from '@/models/envelope';
import type { BackMatter, OscalArtifact, OscalArtifactType } from '@/models/oscalBase';

type Graph = ReadonlyMap<string, ReadonlySet<string>>;

interface MappingCollection {
  mappings?: { sourceResource?: { href?: string }; targetResource?: { href?: string } }[];
  backMatter?: BackMatter;
}

/** What a library document points to: hrefs with the types each may name. Mapping collections are no app type. */
function outgoing(doc: unknown): { backMatter?: BackMatter; refs: { href: string; targetTypes: readonly OscalArtifactType[] }[] } {
  const mapping = (doc as Record<string, unknown> | undefined)?.['mapping-collection'];
  if (mapping) {
    const mc = toAppModel(mapping) as MappingCollection;
    const hrefs = (mc.mappings ?? []).flatMap((m) => [m.sourceResource?.href, m.targetResource?.href]);
    return {
      backMatter: mc.backMatter,
      refs: hrefs.flatMap((href) => (href ? [{ href, targetTypes: ['catalog', 'profile'] as const }] : [])),
    };
  }
  const { type, artifact } = parseOscalDocument<OscalArtifact>(doc);
  return { backMatter: artifact.backMatter, refs: referencesOf(type, artifact) };
}

/** Library path → library paths it uses, each once, itself excluded. `docs`: path → parsed file. */
export function libraryReferenceGraph(entries: readonly LibraryManifestEntry[], docs: ReadonlyMap<string, unknown>): Map<string, Set<string>> {
  const graph = new Map(entries.map((e) => [e.path, new Set<string>()]));
  for (const { path } of entries) {
    const doc = docs.get(path);
    if (!doc) continue;
    const { backMatter, refs } = outgoing(doc);
    for (const { href, targetTypes } of refs) {
      const r = resolveReference({ href, backMatter, baseLibraryPath: path }, { targetTypes, candidates: [], library: entries });
      const matches = r.status === 'resolved' ? [r.match] : r.status === 'ambiguous' ? r.candidates : [];
      const found = matches.flatMap((m) => (m.kind === 'library' ? [m.entry] : []));
      // A profile and its resolved catalog are one document to BSI; other ambiguity is no evidence.
      const sharedId = found[0]?.documentIds?.find((id) => found.every((e) => e.documentIds?.includes(id)));
      if (found.length > 1 && !sharedId) continue;
      for (const e of found) if (e.path !== path) graph.get(path)!.add(e.path);
    }
  }
  return graph;
}

/** PageRank by power iteration, O(iterations × (nodes + edges)); documents without references spread theirs evenly. */
export function pageRank(graph: Graph, damping = 0.85, iterations = 100): Map<string, number> {
  const nodes = [...graph.keys()];
  let rank = new Map(nodes.map((n) => [n, 1 / nodes.length]));
  for (let i = 0; i < iterations; i++) {
    const loose = nodes.reduce((sum, n) => (graph.get(n)!.size === 0 ? sum + rank.get(n)! : sum), 0);
    const next = new Map(nodes.map((n) => [n, (1 - damping + damping * loose) / nodes.length]));
    for (const [from, targets] of graph) {
      for (const to of targets) next.set(to, next.get(to)! + (damping * rank.get(from)!) / targets.size);
    }
    rank = next;
  }
  return rank;
}

/** The entries with `rank` (rounded, so equal ones tie) and `usedBy` (how many library documents use it). */
export function rankLibrary(entries: readonly LibraryManifestEntry[], docs: ReadonlyMap<string, unknown>): LibraryManifestEntry[] {
  const graph = libraryReferenceGraph(entries, docs);
  const rank = pageRank(graph);
  return entries.map((e) => ({
    ...e,
    rank: Number(rank.get(e.path)!.toFixed(5)),
    usedBy: [...graph.values()].filter((targets) => targets.has(e.path)).length,
  }));
}
