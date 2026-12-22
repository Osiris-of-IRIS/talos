// Scale of the star clusters of a catalog's groups. Decision IDs: ADR-0080.
/** Pixels between stars: at most this, less when the largest group would become larger than `MAX_RADIUS`. */
const MAX_SCALE = 3.5;
const MAX_RADIUS = 36;

/** One scale for all groups of a catalog. */
export const scaleFor = (largest: number) => Math.min(MAX_SCALE, MAX_RADIUS / Math.sqrt(Math.max(1, largest)));
