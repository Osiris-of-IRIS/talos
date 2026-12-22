/**
 * Geometry of the astrolabe ring (ADR-0076): segments fill the circle without touching, honest rounding, marks on the rim,
 * names beside the ring that never cover each other.
 * Covers TEST-DASH-09.
 */
import { describe, it, expect } from 'vitest';
import { arcPath, LABEL_STEP, labelPlaces, marksOf, percentOf, RING, segmentAngles } from '@/shared/ring/geometry';

describe('percentOf', () => {
  it.each([
    [0, 0, null],
    [0, 10, 0],
    [10, 10, 100],
    [1, 3, 33],
    [199, 200, 99],
    [1, 1000, 1],
  ])('%i of %i is %s', (part, total, percent) => expect(percentOf(part, total)).toBe(percent));
});

describe('segmentAngles', () => {
  it.each([1, 2, 7, 24])('%i segments go clockwise from the top, equal, with gaps', (n) => {
    const angles = segmentAngles(n);
    expect(angles).toHaveLength(n);
    expect(angles[0]!.start).toBeGreaterThan(0);
    expect(angles.at(-1)!.end).toBeLessThan(360);
    const width = angles[0]!.end - angles[0]!.start;
    angles.forEach((a, i) => {
      expect(a.end - a.start).toBeCloseTo(width);
      if (i > 0) expect(a.start).toBeGreaterThan(angles[i - 1]!.end);
    });
  });
});

describe('arcPath', () => {
  const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number);
  it('starts at the top and turns right', () => {
    const [x0, y0, , , , large, sweep, x1, y1] = numbers(arcPath(100, 0, 90)) as number[];
    expect([x0, y0, large, sweep, x1, y1]).toEqual([0, -100, 0, 1, 100, 0]);
  });
  it('takes the long way for more than half a circle', () => {
    expect(numbers(arcPath(100, 0, 270))[5]).toBe(1);
  });
});

describe('marksOf', () => {
  it('one mark per item, overdue ones first and not twice', () => {
    expect(marksOf({ open: 3, overdue: 1, unplanned: 0 })).toEqual([{ kind: 'overdue', count: 1 }, { kind: 'open', count: 1 }, { kind: 'open', count: 1 }]);
  });
  it('from six on, one per kind with its number', () => {
    expect(marksOf({ open: 5, overdue: 0, unplanned: 0 })).toHaveLength(5);
    expect(marksOf({ open: 6, overdue: 2, unplanned: 0 })).toEqual([{ kind: 'overdue', count: 2 }, { kind: 'open', count: 4 }]);
    expect(marksOf({ open: 9, overdue: 9, unplanned: 0 })).toEqual([{ kind: 'overdue', count: 9 }]);
  });
  it('one hollow mark for failed controls without a POA&M', () => {
    expect(marksOf({ open: 1, overdue: 0, unplanned: 4 })).toEqual([{ kind: 'open', count: 1 }, { kind: 'unplanned', count: 4 }]);
    expect(marksOf({ open: 0, overdue: 0, unplanned: 0 })).toEqual([]);
  });
});

describe('labelPlaces', () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))('%i names: beside the ring, in its height, none on another', (n) => {
    const places = labelPlaces(segmentAngles(n));
    for (const side of ['left', 'right'] as const) {
      const ys = places.filter((p) => p.side === side).map((p) => p.y).sort((a, b) => a - b);
      ys.forEach((y, i) => {
        expect(Math.abs(y)).toBeLessThanOrEqual(RING.height / 2 - LABEL_STEP / 2 + 0.001);
        if (i > 0) expect(y - ys[i - 1]!).toBeGreaterThanOrEqual(LABEL_STEP - 0.001);
      });
    }
  });
  it('the right half of the ring is named on the right, from top to bottom', () => {
    const places = labelPlaces(segmentAngles(4));
    expect(places.map((p) => p.side)).toEqual(['right', 'right', 'left', 'left']);
    expect(places[0]!.y).toBeLessThan(places[1]!.y);
    expect(places[2]!.y).toBeGreaterThan(places[3]!.y);
  });
});
