// "App update available": what to do while two tabs run different releases. Stays until it is settled, so
// it is no toast. Also a newer release the watch for news has found. Decision IDs: ADR-0004, ADR-0012, ADR-0090.
import { useAvailableRelease } from '@/data/availableRelease';
import { useDatabaseUpdate } from '@/data/databaseUpdate';
import { useI18n } from '@/shared/i18n';

export function UpdateNotice() {
  const { t } = useI18n();
  const update = useDatabaseUpdate();
  const release = useAvailableRelease();
  if (update === 'none' && !release) return null;
  const text = update === 'none' ? t('update_release', { version: release ?? '' }) : t(update === 'waiting' ? 'update_waiting' : 'update_outdated');
  return (
    <div role="alert" className="update-notice" data-testid="update-notice">
      <p>
        <strong>{t('update_available')}</strong> {text}
      </p>
      {update !== 'waiting' && (
        <button type="button" data-testid="update-reload" onClick={() => window.location.reload()}>
          {t('update_reload')}
        </button>
      )}
    </div>
  );
}
