// What connected programs may read now, with the way to change it. Decision IDs: ADR-0092.
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { useAutomation } from './store';

export function Shared() {
  const { t } = useI18n();
  const { all, ssps } = useAutomation((s) => s.sharing);
  return (
    <p data-testid="automation-shared">
      {all ? t('auto_shared_all') : ssps.length > 0 ? t('auto_shared_some', { count: ssps.length }) : t('auto_shared_none')}{' '}
      <Link to="/settings?tab=automation&section=sharing">{t('auto_shared_change')}</Link>
    </p>
  );
}
