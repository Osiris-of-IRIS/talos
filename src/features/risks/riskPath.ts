import type { RiskRow } from '@/data/riskRows';

/** Where one decides about a risk: that of a control with its POA&M, any other on its own page (ADR-0114 §3). */
export const riskPath = ({ poam, key, controlId }: Pick<RiskRow, 'poam' | 'key' | 'controlId'>): string => (controlId ? `/poams/${poam}/risks` : `/risks/${poam}/${encodeURIComponent(key)}`);
