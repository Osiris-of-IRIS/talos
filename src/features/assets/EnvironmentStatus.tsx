// How far the BSI library documents of an environment are, and which are missing. Decision IDs: ADR-0081.
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { useEnvironmentStore } from './environmentStore';
import './environment.css';

export function EnvironmentStatus() {
  const { t } = useI18n();
  const { phase, wanted, done, results, retry } = useEnvironmentStore();
  const failed = results.filter((r) => r.outcome === 'failed');
  const running = phase === 'library' && wanted.length > 0;
  return (
    <div className="environment-status" role="status" data-testid="environment-status">
      {running && (
        <>
          <progress max={wanted.length} value={done} aria-label={t('environment_library_progress')} />
          <span>
            {t('environment_library_loading', { done, total: wanted.length })} <strong>{wanted[done]?.title}</strong>
          </span>
        </>
      )}
      {phase === 'idle' && failed.length > 0 && (
        <>
          <span>
            <Icon name="warning" /> {t('environment_library_failed')} <strong>{failed.map((r) => r.ref.title).join(', ')}</strong>
          </span>
          <button type="button" data-testid="environment-retry" onClick={() => void retry()}>
            {t('environment_retry')}
          </button>
        </>
      )}
      {phase === 'idle' && failed.length === 0 && results.length > 0 && (
        <span>✓ {results.length === 1 ? t('environment_library_ready_one') : t('environment_library_ready', { count: results.length })}</span>
      )}
    </div>
  );
}
