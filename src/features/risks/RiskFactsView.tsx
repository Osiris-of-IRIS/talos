// What is known about a risk, for who has to decide (ADR-0103, ADR-0114). Decision IDs: ADR-0103, ADR-0114.
import type { ReactNode } from 'react';
import { isException, type RiskFacts } from '@/data/riskAnalysis';

import type { RiskMethod } from '@/models/riskMethod';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useGradeTexts } from './gradeTexts';
import '@/features/poams/actions.css';

export function RiskFactsView({ facts, method, due }: { facts: RiskFacts; method: RiskMethod | undefined; due?: string }) {
  const { t } = useI18n();
  const texts = useGradeTexts(method);
  const { rating, residual, treatment } = facts;
  const none = '—';
  const long = (label: string, value: string): [string, ReactNode] => [label, value ? <MarkupView value={value} label={label} /> : none];
  const rows: [label: string, value: ReactNode][] = [
    long(t('risks_analysis_description'), facts.description),
    [t('risks_analysis_threats'), facts.threats.join(', ') || none],
    [t('risks_analysis_goals'), facts.goals.map((g) => t(`attribute_${g}`)).join(', ') || none],
    long(t('risks_analysis_in_place'), facts.inPlace),
    [t('risks_analysis_likelihood'), facts.likelihood ? texts.likelihood(facts.likelihood) : none],
    [t('risks_analysis_impact'), facts.impact ? texts.impact(facts.impact) : none],
    long(t('risks_analysis_impact_reason'), facts.impactReason),
    [t('risks_analysis_treatment'), treatment ? t(`risk_treatment_${treatment}`) : none],
    long(t('risks_analysis_measures'), facts.measures),
    ...(due ? [[t('risks_due_measures'), due] as [string, ReactNode]] : []),
    [t('risks_analysis_priority'), facts.priority ?? none],
    [t('risks_analysis_owner'), facts.by || none],
  ];
  return (
    <div data-testid="risk-analysis">
      {rating && (
        <p>
          <strong>
            {residual && treatment !== 'accept' ? t('risks_analysis_level_after', { level: texts.level(rating.level), after: texts.level(residual.level) }) : t('risks_analysis_level', { level: texts.level(rating.level) })}
          </strong>
        </p>
      )}
      {method && isException(facts, method.acceptable) && (
        <p role="note" data-testid="risk-exception">
          <Icon name="warning" /> {t('risks_exception', { level: texts.level(method.acceptable) })}
        </p>
      )}
      <dl className="risk-facts">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
