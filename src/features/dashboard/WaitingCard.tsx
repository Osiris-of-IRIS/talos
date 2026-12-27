// What the management has to decide, each with the way there (ADR-0115 §3). Decision IDs: ADR-0115, ADR-0114, ADR-0103.
import { Link } from 'react-router-dom';
import type { Waiting } from '@/data/riskOverview';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Card } from './parts';

export function WaitingCard({ waiting }: { waiting: readonly Waiting[] }) {
  const { t } = useI18n();
  return (
    <Card title={t('dashboard_waiting')} testId="dashboard-waiting" strip info={<p>{t('dashboard_waiting_info')}</p>}>
      {waiting.length === 0 ? (
        <p data-testid="dashboard-waiting-none"><Icon name="confirm" /> {t('dashboard_waiting_none')}</p>
      ) : (
        <ul className="dash-list">
          {waiting.map(({ id, count, exceptions, to }) => (
            <li key={id}>
              <Link to={to} data-testid={`waiting-${id}`}>
                <b>{count}</b>
                <span>
                  {t(`dashboard_waiting_${id}`)}
                  {exceptions !== undefined && <small>{t('dashboard_waiting_exceptions', { count: exceptions })}</small>}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
