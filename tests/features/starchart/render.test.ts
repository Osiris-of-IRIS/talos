/**
 * Drawing the starchart (ADR-0075 §4): shown relationships in their colours, hidden ones not; a highlighted
 * star shows all of its own; names when there is room; the same number of strokes whatever is highlighted.
 * Decision IDs: ADR-0001, ADR-0075. Covers TEST-STAR-03.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeKind } from '@/features/starchart/graph';
import { layoutStars } from '@/features/starchart/layout';
import type { Palette } from '@/features/starchart/palette';
import { withAlpha } from '@/features/starchart/palette';
import { drawBase, drawHighlight, type Scene } from '@/features/starchart/render';
import { fakeContext, installFakeCanvas } from './fakeCanvas';
import { fakeGraph } from './fakeGraph';

const kinds: Record<EdgeKind, string> = {
  equal: '#000001', subset: '#000002', superset: '#000003', intersects: '#000004', other: '#000005', related: '#000006', required: '#000007',
};
const palette: Palette = { dark: true, background: '#101010', glow: '#202020', text: '#eeeeee', muted: '#999999', bronze: '#aa7733', star: '#ffffff', tints: ['#111111', '#222222', '#333333', '#444444'], kinds };
const size = { width: 1200, height: 800 };

function scene(shown: EdgeKind[], clustered = 1): Scene {
  const graph = fakeGraph([[6, 4], [5]], [[0, 10], [1, 11]]);
  graph.edges[1]!.kind = 'intersects';
  graph.edgesOf[0]!.push(2);
  graph.edgesOf[2]!.push(2);
  graph.edges.push({ a: 0, b: 2, kind: 'required' });
  const layout = layoutStars(graph);
  return { graph, layout, positions: layout.clustered, clustered, kinds: new Set(shown), lines: 1, captions: ['10 controls', '5 controls'], pixelRatio: 1 };
}
const lineColors = (strokes: { color: string; curves: number }[]) => [...new Set(strokes.filter((s) => s.curves > 0).map((s) => s.color))];

beforeEach(() => void installFakeCanvas());
afterEach(() => vi.restoreAllMocks());

describe('drawBase', () => {
  const draw = (s: Scene, scale = 1) => {
    const { ctx, drawn } = fakeContext();
    drawBase(ctx, s, { x: 0, y: 0, scale }, size, palette);
    return drawn;
  };

  it('draws only the shown relationships, overlapping ones dashed', () => {
    const { strokes } = draw(scene(['subset', 'intersects']));
    expect(lineColors(strokes)).toEqual([kinds.subset, kinds.intersects]);
    expect(strokes.find((s) => s.color === kinds.intersects)!.dash).not.toEqual([]);
    expect(strokes.find((s) => s.color === kinds.subset)!.dash).toEqual([]);
    expect(lineColors(draw(scene([])).strokes)).toEqual([]);
  });

  it('names galaxies always, clusters only when shown, stars only when close', () => {
    expect(draw(scene([])).texts).toEqual(expect.arrayContaining(['GALAXY 0', '10 controls', 'C0']));
    expect(draw(scene([], 0)).texts).not.toContain('C0');
    expect(draw(scene([])).texts).not.toContain('S0');
    expect(draw(scene([]), 3).texts).toContain('S0');
  });

  it('has the sky of the theme, a black one, or none for a transparent picture', () => {
    const backgrounds = (sky?: 'black' | 'none') => {
      const { ctx, drawn } = fakeContext();
      drawBase(ctx, scene([]), { x: 0, y: 0, scale: 1 }, size, palette, sky);
      return drawn.backgrounds;
    };
    expect(backgrounds()[0]).toBe(palette.background);
    expect(backgrounds('black')).toEqual(['#000000']);
    expect(backgrounds('none')).toEqual([]);
  });

  it('leaves out what is outside the view', () => {
    const { ctx, drawn } = fakeContext();
    drawBase(ctx, scene(['subset']), { x: 1e6, y: 1e6, scale: 1 }, size, palette);
    expect(drawn.images).toBe(0);
    expect(lineColors(drawn.strokes)).toEqual([]);
  });
});

it('drawHighlight draws every relationship of the star, also hidden ones, and names both ends', () => {
  const { ctx, drawn } = fakeContext();
  drawHighlight(ctx, scene([]), { x: 0, y: 0, scale: 1 }, size, palette, { star: 0, strength: 1, time: 100 });
  expect(lineColors(drawn.strokes)).toEqual([kinds.subset, kinds.required]);
  expect(drawn.texts).toEqual(expect.arrayContaining(['S0', 'S10', 'S2']));
  expect(drawn.texts).not.toContain('S1');
});

it('withAlpha keeps the colour', () => {
  expect(withAlpha('#ff8000', 0)).toBe('rgba(255,128,0,0)');
  expect(withAlpha('rebeccapurple', 0)).toBe('transparent');
});
