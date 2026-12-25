// How many risks of a system wait for the management, and how many still need work, with the way to them. Nothing if there are none.
// Decision IDs: ADR-0103.
import { Link } from 'react-router-dom';
import type { RiskCase } from '@/data/riskApproval';
import { Icon } from '@/shared/icon/Icon';
import { useI18n } from '@/shared/i18n';

export function RiskNotice({ poam, cases }: { poam: string; cases: readonly RiskCase[] }) {
  const { t } = useI18n();
  const steps = cases.map((c) => c.step);
  const decide = steps.filter((s) => s === 'decide').length;
  const todo = steps.filter((s) => s === 'classify' || s === 'analyse').length;
  if (decide + todo === 0) return null;
  return (
    <p role="note" data-testid="risk-notice">
      <Icon name="tip" /> {decide > 0 && t('risks_notice_decide', { count: decide })} {todo > 0 && t('risks_notice_todo', { count: todo })}{' '}
      <Link to={`/poams/${poam}/risks`}>{t('risks_heading')}</Link>
    </p>
  );
}
