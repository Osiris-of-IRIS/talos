// Systems whose POA&M does not say yet what their audits found, with the way to update it (ADR-0101 §2). Decision IDs: ADR-0101.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StoredArtifact } from '@/data/db';
import { Icon } from '@/shared/icon/Icon';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { waitingActions } from './actions';

/** `records`: the documents of the page; it looks again when they change. */
export function WaitingActions({ records }: { records: readonly StoredArtifact[] }) {
  const { t } = useI18n();
  const [waiting, setWaiting] = useState<Awaited<ReturnType<typeof waitingActions>>>([]);
  useEffect(() => {
    let active = true;
    waitingActions().then(
      (found) => active && setWaiting(found),
      (error: unknown) => logger.error('Waiting actions could not be worked out', ['ADR-0101'], { component: 'poams', error: String(error) }),
    );
    return () => {
      active = false;
    };
  }, [records]);
  if (waiting.length === 0) return null;
  return (
    <div role="note" data-testid="actions-waiting">
      <p>
        <Icon name="tip" /> {t('actions_waiting')}
      </p>
      <ul>
        {waiting.map(({ uuid, title, count }) => (
          <li key={uuid}>
            <Link to={`/ssps/${uuid}/actions`}>{title}</Link>: {t('actions_waiting_count', { count })}
          </li>
        ))}
      </ul>
    </div>
  );
}
