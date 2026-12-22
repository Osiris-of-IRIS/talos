/**
 * Starchart layout (ADR-0075 §3): the same data gives the same picture, no star on another, clusters and
 * galaxies apart, source and target side by side; fast for all of BSI's catalogs together.
 * Decision IDs: ADR-0001, ADR-0075. Covers TEST-STAR-02.
 */
import { describe, expect, it } from 'vitest';
import { layoutStars, nearestStar, starInDirection, type Positions } from '@/features/starchart/layout';
import type { StarGraph } from '@/features/starchart/graph';
import { fakeGraph } from './fakeGraph';

const gap = (p: Positions, stars: readonly number[]) => {
  let min = Infinity;
  for (const a of stars) for (const b of stars) if (a < b) min = Math.min(min, Math.hypot(p.x[a]! - p.x[b]!, p.y[a]! - p.y[b]!));
  return min;
};
const all = (g: StarGraph) => g.stars.map((_, i) => i);

describe.each(['clustered', 'free'] as const)('%s', (mode) => {
  const g = fakeGraph([[60, 25, 1, 8], [40, 40]]);
  const layout = layoutStars(g);

  it('is the same every time', () => {
    expect(layoutStars(fakeGraph([[60, 25, 1, 8], [40, 40]]))[mode]).toEqual(layout[mode]);
  });

  it('keeps stars apart and inside their galaxy, galaxies apart', () => {
    expect(gap(layout[mode], all(g))).toBeGreaterThan(8);
    g.stars.forEach((s, i) => {
      const c = layout.galaxies[s.galaxy]!;
      expect(Math.hypot(layout[mode].x[i]! - c.x, layout[mode].y[i]! - c.y)).toBeLessThanOrEqual(c.r);
    });
    const [a, b] = layout.galaxies;
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(a!.r + b!.r);
  });
});

it('clusters do not overlap', () => {
  const g = fakeGraph([[90, 60, 60, 30, 12, 5, 3, 1, 1]]);
  const { clusters } = layoutStars(g);
  clusters.forEach((a, i) => clusters.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r)));
});

it('the galaxy with the most mapping lines is in the middle, a single partner to its left', () => {
  const { galaxies } = layoutStars(fakeGraph([[30], [30]], [[31, 0], [32, 1]]));
  expect(galaxies[1]!.x).toBeLessThan(galaxies[0]!.x);
  const three = layoutStars(fakeGraph([[10], [30], [10]], [[0, 11], [41, 12], [42, 13]]));
  expect(three.galaxies[0]!.x).toBeLessThan(three.galaxies[1]!.x === 0 ? 0 : Infinity);
  expect([three.galaxies[1]!.x, three.galaxies[1]!.y]).toEqual([0, 0]);
});

it('finds the star under the pointer and the next one in a direction', () => {
  const p = { x: Float32Array.of(0, 20, -20, 0), y: Float32Array.of(0, 2, 0, 50) };
  expect(nearestStar(p, 18, 0, 5)).toBe(1);
  expect(nearestStar(p, 10, 25, 5)).toBe(-1);
  expect(starInDirection(p, 0, 1, 0)).toBe(1);
  expect(starInDirection(p, 0, -1, 0)).toBe(2);
  expect(starInDirection(p, 0, 0, 1)).toBe(3);
  expect(starInDirection(p, 0, 0, -1)).toBe(0); // none there: stay
});

it('an empty chart has a size too', () => {
  const { bounds } = layoutStars(fakeGraph([]));
  expect(bounds.right).toBeGreaterThan(bounds.left);
});

it('lays out 4,000 stars in under 100 ms', () => {
  const g = fakeGraph([Array(21).fill(48), Array(14).fill(65), Array(5).fill(170), Array(100).fill(12)]);
  expect(g.stars.length).toBeGreaterThan(3900);
  layoutStars(g); // warm up
  const start = performance.now();
  layoutStars(g);
  expect(performance.now() - start).toBeLessThan(100);
});
