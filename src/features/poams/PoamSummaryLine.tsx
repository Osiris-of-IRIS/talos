// "3 open · 1 overdue · 2 closed" (ADR-0059). Decision IDs: ADR-0059, ADR-0011.
import { useI18n } from '@/shared/i18n';
import type { PoamSummary } from '@/data/poamGeneration';
import { Icon } from '@/shared/icon/Icon';

export function PoamSummaryLine({ summary }: { summary: PoamSummary }) {
  const { t } = useI18n();
  return (
    <small data-testid="poam-summary">
      {t('poam_summary_open', { count: String(summary.open) })} ·{' '}
      <span className={summary.overdue > 0 ? 'list-alarm' : undefined}><Icon name="overdue" /> {t('poam_summary_overdue', { count: String(summary.overdue) })}</span> · ✓{' '}
      {t('poam_summary_closed', { count: String(summary.closed) })}
    </small>
  );
}
