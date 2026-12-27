// The grades of a risk in the words of the institution, else in those of BSI (ADR-0114 §1). Decision IDs: ADR-0114, ADR-0103.
import { useMemo } from 'react';
import type { Impact, Likelihood, RiskLevel } from '@/models/riskLevel';
import type { Grade, RiskMethod } from '@/models/riskMethod';
import { useI18n, type TranslateParams } from '@/shared/i18n';

type T = (key: string, params?: TranslateParams) => string;
const withCriterion = ({ name, criterion }: Grade) => (criterion ? `${name} (${criterion})` : name);

export const gradeTexts = (t: T, method: RiskMethod | undefined) => ({
  likelihood: (id: Likelihood): string => (method ? withCriterion(method.likelihood[id]) : t(`risk_likelihood_${id}`)),
  impact: (id: Impact): string => (method ? withCriterion(method.impact[id]) : t(`risk_impact_${id}`)),
  /** Short, for the edge of a matrix. */
  likelihoodName: (id: Likelihood): string => method?.likelihood[id].name ?? t(`risk_method_likelihood_${id}`),
  impactName: (id: Impact): string => method?.impact[id].name ?? t(`risk_method_impact_${id}`),
  level: (id: RiskLevel): string => (method ? method.levels[id] : t(`risk_level_${id}`)),
});

export function useGradeTexts(method: RiskMethod | undefined): ReturnType<typeof gradeTexts> {
  const { t } = useI18n();
  return useMemo(() => gradeTexts(t, method), [t, method]);
}
