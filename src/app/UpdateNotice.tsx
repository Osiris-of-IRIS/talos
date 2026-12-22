// "App update available": what to do while two tabs run different releases. Stays until it is settled, so
// it is no toast. Decision IDs: ADR-0004, ADR-0012.
import { useDatabaseUpdate } from '@/data/databaseUpdate';
import { useI18n } from '@/shared/i18n';

export function UpdateNotice() {
  const { t } = useI18n();
  const update = useDatabaseUpdate();
  if (update === 'none') return null;
  return (
    <div role="alert" className="update-notice" data-testid="update-notice">
      <p>
        <strong>{t('update_available')}</strong> {t(update === 'waiting' ? 'update_waiting' : 'update_outdated')}
      </p>
      {update === 'outdated' && (
        <button type="button" data-testid="update-reload" onClick={() => window.location.reload()}>
          {t('update_reload')}
        </button>
      )}
    </div>
  );
}
