/**
 * Geometry of the astrolabe ring (ADR-0076). Pure. The middle of the ring is (0, 0); angles are in degrees, clockwise from
 * the top. Decision IDs: ADR-0076.
 */
export const RING = {
  /** Of the drawing: the ring with a column of names on both sides. */
  width: 810,
  height: 430,
  /** Middle and thickness of the segments. */
  radius: 148,
  band: 34,
  /** The scale with its ticks. */
  scale: 173,
  /** Where the marks are. */
  rim: 193,
  /** Where the names begin. */
  names: 222,
} as const;
/** Height of a name with the line below it. */
export const LABEL_STEP = 33;

export interface Arc {
  start: number;
  end: number;
}
export type MarkKind = 'overdue' | 'open' | 'unplanned';
export interface Mark {
  kind: MarkKind;
  count: number;
}

/** Rounded, but 100 means all and 0 none; null: a share of nothing. */
export function percentOf(part: number, total: number): number | null {
  if (total === 0) return null;
  const rounded = Math.round((part / total) * 100);
  if (part < total) return part > 0 ? Math.min(99, Math.max(1, rounded)) : 0;
  return 100;
}

export function pointAt(radius: number, angle: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180;
  return { x: radius * Math.sin(a), y: -radius * Math.cos(a) };
}

export function segmentAngles(count: number): Arc[] {
  const width = 360 / count;
  const gap = Math.min(3, width * 0.12);
  return Array.from({ length: count }, (_, i) => ({ start: i * width + gap / 2, end: (i + 1) * width - gap / 2 }));
}

const short = (n: number) => String(Math.round(n * 100) / 100 || 0);

export function arcPath(radius: number, start: number, end: number): string {
  const [a, b] = [pointAt(radius, start), pointAt(radius, end)];
  return `M ${short(a.x)} ${short(a.y)} A ${radius} ${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${short(b.x)} ${short(b.y)}`;
}

const MAX_SINGLE_MARKS = 5;

export function marksOf({ open, overdue, unplanned }: { open: number; overdue: number; unplanned: number }): Mark[] {
  const kinds: Mark[] = [
    { kind: 'overdue', count: overdue },
    { kind: 'open', count: open - overdue },
  ];
  const marks =
    open > MAX_SINGLE_MARKS
      ? kinds.filter((m) => m.count > 0)
      : kinds.flatMap(({ kind, count }) => Array.from({ length: count }, (): Mark => ({ kind, count: 1 })));
  return unplanned > 0 ? [...marks, { kind: 'unplanned', count: unplanned }] : marks;
}

export interface LabelPlace {
  side: 'left' | 'right';
  y: number;
}

/** A name stands at the height of its segment, moved as little as needed to keep clear of the ones around it. */
export function labelPlaces(arcs: readonly Arc[]): LabelPlace[] {
  const places = arcs.map(({ start, end }): LabelPlace => {
    const middle = (start + end) / 2;
    return { side: middle < 180 ? 'right' : 'left', y: pointAt(RING.rim, middle).y };
  });
  const limit = (RING.height - LABEL_STEP) / 2;
  for (const side of ['left', 'right'] as const) {
    const column = places.filter((p) => p.side === side).sort((a, b) => a.y - b.y);
    column.forEach((p, i) => (p.y = Math.max(p.y, i > 0 ? column[i - 1]!.y + LABEL_STEP : -limit)));
    for (let i = column.length - 1; i >= 0; i--) {
      column[i]!.y = Math.min(column[i]!.y, i < column.length - 1 ? column[i + 1]!.y - LABEL_STEP : limit);
    }
  }
  return places;
}
