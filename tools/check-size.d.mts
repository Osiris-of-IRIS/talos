// Type declarations for tools/check-size.mjs (plain Node ESM, imported by vitest). ADR-0074.
export const LIMITS: { shellKb: number; imageKb: number };
export function measureBuild(dist: string): { shellKb: number; problems: string[] };
