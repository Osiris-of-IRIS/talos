/** A graph with galaxies of given cluster sizes, and mapping lines between star numbers. */
import type { StarGraph } from '@/features/starchart/graph';

export function fakeGraph(galaxies: number[][], lines: [number, number][] = []): StarGraph {
  const g: StarGraph = { galaxies: [], clusters: [], stars: [], edges: [], edgesOf: [], notShown: 0 };
  galaxies.forEach((sizes, galaxy) => {
    g.galaxies.push({ id: `g${galaxy}`, title: `Galaxy ${galaxy}`, kind: 'catalog', stars: [], clusters: [], total: sizes.reduce((a, b) => a + b, 0) });
    for (const size of sizes) {
      const cluster = g.clusters.length;
      g.clusters.push({ galaxy, name: `C${cluster}`, title: `Cluster ${cluster}`, stars: [] });
      g.galaxies[galaxy]!.clusters.push(cluster);
      for (let i = 0; i < size; i++) {
        const star = g.stars.length;
        g.stars.push({ galaxy, cluster, name: `S${star}`, title: `Star ${star}`, id: `s${star}` });
        g.edgesOf.push([]);
        g.galaxies[galaxy]!.stars.push(star);
        g.clusters[cluster]!.stars.push(star);
      }
    }
  });
  for (const [a, b] of lines) {
    g.edgesOf[a]!.push(g.edges.length);
    g.edgesOf[b]!.push(g.edges.length);
    g.edges.push({ a, b, kind: 'subset', relationship: 'subset-of', mapping: 'm' });
  }
  return g;
}
