// "3 satisfied · 1 not satisfied · 2 not assessed" (ADR-0058). Decision IDs: ADR-0058, ADR-0011.
import { useI18n } from '@/shared/i18n';
import type { ResultSummary } from '@/data/assessmentResultsGeneration';

export function ResultSummaryLine({ summary }: { summary: ResultSummary }) {
  const { t } = useI18n();
  return (
    <small data-testid="ar-summary">
      ✓ {t('ar_summary_satisfied', { count: String(summary.satisfied) })} ·{' '}
      <span className={summary.notSatisfied > 0 ? 'list-alarm' : undefined}>✗ {t('ar_summary_not_satisfied', { count: String(summary.notSatisfied) })}</span> · ○{' '}
      {t('ar_summary_not_assessed', { count: String(summary.notAssessed) })}
    </small>
  );
}
