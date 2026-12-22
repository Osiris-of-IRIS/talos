/**
 * Where the stars are (ADR-0075 §3). Computed, not simulated: the same data always gives the same picture.
 * Stars follow the golden angle (as sunflower seeds do), so they are evenly apart without a check of every
 * pair. Two arrangements, so the page can move the stars between them: `clustered` puts each group in its own
 * disc, `free` bends the whole galaxy into spiral arms. O(stars + clusters²). Pure. Decision IDs: ADR-0075.
 */
import type { StarGraph } from './graph';

export interface Positions {
  x: Float32Array;
  y: Float32Array;
}
export interface Disc {
  x: number;
  y: number;
  r: number;
}
export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface StarLayout {
  clustered: Positions;
  free: Positions;
  galaxies: Disc[];
  clusters: Disc[];
  bounds: Bounds;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Scales of the sunflower pattern: neighbours are about 1.7 times as far apart. */
const CLUSTER_SCALE = 7.5;
const FREE_SCALE = 11.5;
const MARGIN = 16;
export const SPIRAL_ARMS = 3;
/** How far an arm turns from the centre to the rim. */
export const SPIRAL_TWIST = 2.6;
/** Between galaxies, for the name under each. */
const LABEL_SPACE = 130;
/** Directions around the middle, in half turns: a screen is wider than high, so the largest go left and right. */
const PLACES = [1, 0, -0.45, 0.55, -0.72, 0.28, -0.2, 0.8];
/** The line through the galaxies is slightly tilted: it looks less like a diagram. */
const TILT = -0.12;

/** Stars pushed towards spiral arms: the angle is bent, never past a neighbour (amplitude < 1). */
function spiralAngle(angle: number, radius: number): number {
  const phase = SPIRAL_ARMS * (angle - SPIRAL_TWIST * radius);
  return angle - (0.55 * Math.min(1, radius * 2) * Math.sin(phase)) / SPIRAL_ARMS;
}

/** Discs without overlap: the largest in the middle, each next one at the first free place on a spiral around it. */
function packDiscs(radii: readonly number[]): Disc[] {
  const placed: Disc[] = [];
  const discs = new Array<Disc>(radii.length);
  const order = radii.map((_, i) => i).sort((a, b) => radii[b]! - radii[a]! || a - b);
  let from = 0;
  let last = Infinity;
  for (const i of order) {
    const r = radii[i]!;
    // Places that were taken for a disc of the same size stay taken.
    if (r !== last) from = 0;
    last = r;
    for (let step = from; ; step++) {
      const distance = 6 * Math.sqrt(step);
      const x = distance * Math.cos(step * GOLDEN_ANGLE);
      const y = distance * Math.sin(step * GOLDEN_ANGLE);
      if (placed.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= (p.r + r) ** 2)) {
        from = step;
        discs[i] = { x, y, r };
        placed.push(discs[i]!);
        break;
      }
    }
  }
  return discs;
}

/** The galaxy with the most mapping lines in the middle, the others around it by size. */
function placeGalaxies(graph: StarGraph, radii: readonly number[]): Disc[] {
  if (radii.length === 0) return [];
  const lines = radii.map(() => 0);
  for (const e of graph.edges) {
    const [a, b] = [graph.stars[e.a]!.galaxy, graph.stars[e.b]!.galaxy];
    if (a === b) continue;
    lines[a]!++;
    lines[b]!++;
  }
  const hub = lines.reduce(
    (best, n, i) => (n > lines[best]! || (n === lines[best]! && radii[i]! > radii[best]!) ? i : best),
    0,
  );
  const discs = new Array<Disc>(radii.length);
  discs[hub] = { x: 0, y: 0, r: radii[hub]! };
  const others = radii.map((_, i) => i).filter((i) => i !== hub).sort((a, b) => radii[b]! - radii[a]! || a - b);
  const placed = [discs[hub]!];
  others.forEach((i, n) => {
    const r = radii[i]!;
    const angle = (PLACES[n % PLACES.length]!) * Math.PI + TILT;
    const space = LABEL_SPACE + 0.35 * Math.min(r, radii[hub]!);
    let distance = radii[hub]! + r + space;
    const at = (d: number): Disc => ({ x: d * Math.cos(angle), y: d * Math.sin(angle), r });
    while (placed.some((p) => Math.hypot(p.x - at(distance).x, p.y - at(distance).y) < p.r + r + LABEL_SPACE)) distance += 40;
    discs[i] = at(distance);
    placed.push(discs[i]!);
  });
  return discs;
}

export function layoutStars(graph: StarGraph): StarLayout {
  const n = graph.stars.length;
  const clustered = { x: new Float32Array(n), y: new Float32Array(n) };
  const free = { x: new Float32Array(n), y: new Float32Array(n) };
  const clusters = new Array<Disc>(graph.clusters.length);

  /** A galaxy without clusters looks the same in both arrangements. Returns its radius. */
  const placeFree = (stars: readonly number[], into = [free, clustered]) => {
    const radius = FREE_SCALE * Math.sqrt(stars.length);
    stars.forEach((s, i) => {
      const r = FREE_SCALE * Math.sqrt(i + 0.5);
      const angle = spiralAngle(i * GOLDEN_ANGLE, r / radius);
      for (const positions of into) {
        positions.x[s] = r * Math.cos(angle);
        positions.y[s] = r * Math.sin(angle);
      }
    });
    return Math.max(48, radius + MARGIN);
  };
  const radii = graph.galaxies.map((galaxy) => {
    // Stars outside any group are a disc of their own.
    const loose = galaxy.stars.filter((s) => graph.stars[s]!.cluster < 0);
    const groups = [...galaxy.clusters.map((c) => graph.clusters[c]!.stars), ...(loose.length ? [loose] : [])];
    if (galaxy.clusters.length === 0) return placeFree(galaxy.stars);
    const discs = packDiscs(groups.map((stars) => CLUSTER_SCALE * Math.sqrt(stars.length) + MARGIN));
    // The middle of the picture is the middle of the discs, not of the largest one.
    const [cx, cy] = middle(discs);
    let clusteredRadius = 0;
    groups.forEach((stars, g) => {
      const disc = discs[g]!;
      disc.x -= cx;
      disc.y -= cy;
      clusteredRadius = Math.max(clusteredRadius, Math.hypot(disc.x, disc.y) + disc.r);
      const cluster = galaxy.clusters[g];
      if (cluster !== undefined) clusters[cluster] = disc;
      stars.forEach((s, i) => {
        const r = CLUSTER_SCALE * Math.sqrt(i + 0.5);
        const angle = i * GOLDEN_ANGLE + g;
        clustered.x[s] = disc.x + r * Math.cos(angle);
        clustered.y[s] = disc.y + r * Math.sin(angle);
      });
    });
    return Math.max(placeFree(galaxy.stars, [free]), clusteredRadius);
  });

  const galaxies = placeGalaxies(graph, radii);
  graph.stars.forEach((star, s) => {
    const { x, y } = galaxies[star.galaxy]!;
    clustered.x[s]! += x;
    clustered.y[s]! += y;
    free.x[s]! += x;
    free.y[s]! += y;
  });
  graph.clusters.forEach((cluster, c) => {
    clusters[c]!.x += galaxies[cluster.galaxy]!.x;
    clusters[c]!.y += galaxies[cluster.galaxy]!.y;
  });
  return { clustered, free, galaxies, clusters, bounds: boundsOf(galaxies) };
}

function boundsOf(discs: readonly Disc[]): Bounds {
  if (discs.length === 0) return { left: -100, right: 100, top: -100, bottom: 100 };
  return {
    left: Math.min(...discs.map((d) => d.x - d.r)),
    right: Math.max(...discs.map((d) => d.x + d.r)),
    top: Math.min(...discs.map((d) => d.y - d.r)),
    bottom: Math.max(...discs.map((d) => d.y + d.r)),
  };
}

function middle(discs: readonly Disc[]): [number, number] {
  const b = boundsOf(discs);
  return [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
}

/** The star at a point, at most `reach` away, or -1. */
export function nearestStar({ x, y }: Positions, px: number, py: number, reach: number): number {
  let best = -1;
  let distance = reach * reach;
  for (let i = 0; i < x.length; i++) {
    const d = (x[i]! - px) ** 2 + (y[i]! - py) ** 2;
    if (d <= distance) {
      distance = d;
      best = i;
    }
  }
  return best;
}

/** The next star to the right (1, 0), left, below (0, 1) or above, for the arrow keys; the same one if there is none. */
export function starInDirection({ x, y }: Positions, from: number, dx: number, dy: number): number {
  let best = from;
  let score = Infinity;
  for (let i = 0; i < x.length; i++) {
    const along = (x[i]! - x[from]!) * dx + (y[i]! - y[from]!) * dy;
    if (i === from || along <= 0) continue;
    const across = Math.abs((x[i]! - x[from]!) * dy) + Math.abs((y[i]! - y[from]!) * dx);
    if (across > along * 1.5) continue;
    const s = along + 2 * across;
    if (s < score) {
      score = s;
      best = i;
    }
  }
  return best;
}
