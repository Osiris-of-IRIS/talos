/**
 * The sunflower pattern of the starchart, and a cluster drawn with it (ADR-0075 §3, ADR-0080 §1). Its area grows with the number of
 * stars, so clusters of one scale can be compared. O(stars). Pure. Decision IDs: ADR-0080, ADR-0075.
 */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Place of star `i`; `turn` rotates the whole pattern. */
export function sunflower(i: number, scale: number, turn = 0): { x: number; y: number } {
  const r = scale * Math.sqrt(i + 0.5);
  const angle = i * GOLDEN_ANGLE + turn;
  return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
}

/** Radius of a star, as a part of the scale. */
const STAR = 0.62;
export const clusterRadius = (stars: number, scale: number) => scale * (Math.sqrt(stars) + STAR);

const n = (value: number) => String(Math.round(value * 100) / 100);

/** `stars`: true for an active control, false for a withdrawn one. One path for each kind, around (0, 0). */
export function starPaths(stars: readonly boolean[], scale: number): { active: string; withdrawn: string; radius: number } {
  const paths = { active: '', withdrawn: '' };
  stars.forEach((active, i) => {
    const { x, y } = sunflower(i, scale);
    const r = n(scale * STAR);
    const d = n(scale * STAR * 2);
    paths[active ? 'active' : 'withdrawn'] += `M${n(x - scale * STAR)} ${n(y)}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 -${d} 0`;
  });
  return { ...paths, radius: clusterRadius(stars.length, scale) };
}
