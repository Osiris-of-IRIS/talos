// The method TALOS proposes after BSI 200-3 and 300-1 (ADR-0114 §1). Decision IDs: ADR-0114.
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, RISK_LEVELS } from '@/models/riskLevel';
import { METHOD_TEXTS, type RiskMethod } from '@/models/riskMethod';

const each = <T extends string, V>(ids: readonly T[], valueOf: (id: T) => V) => Object.fromEntries(ids.map((id) => [id, valueOf(id)])) as Record<T, V>;

/** In the language of the page: from the first save on it is the institution's own text. */
export const proposedMethod = (t: (key: string) => string): RiskMethod => ({
  texts: each(METHOD_TEXTS, (id) => t(`risk_method_proposal_${id}`)),
  likelihood: each(LIKELIHOODS, (id) => ({ name: t(`risk_method_likelihood_${id}`), criterion: t(`risk_method_likelihood_${id}_when`) })),
  impact: each(IMPACTS, (id) => ({ name: t(`risk_method_impact_${id}`), criterion: t(`risk_method_impact_${id}_when`) })),
  levels: each(RISK_LEVELS, (id) => t(`risk_level_${id}`)),
  matrix: BSI_MATRIX,
  acceptable: 'medium',
});
