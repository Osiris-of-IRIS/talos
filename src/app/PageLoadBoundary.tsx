/**
 * Pages are loaded on demand. If the file cannot be fetched (offline, or a new release removed it while the
 * app was open), React would unmount the whole app: show what happened and a reload button instead. Any
 * other error is passed on. Decision IDs: ADR-0074, ADR-0004.
 */
import { Component, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';

/** What Chromium, Firefox, Safari and Vite say when a page's file is missing. */
const LOAD_ERROR = /dynamically imported module|importing a module script failed|unable to preload css/i;

function PageLoadError() {
  const { t } = useI18n();
  return (
    <main role="alert" data-testid="page-load-error">
      <p>{t('page_load_failed')}</p>
      <button type="button" data-testid="page-load-reload" onClick={() => window.location.reload()}>
        {t('page_load_reload')}
      </button>
    </main>
  );
}

export class PageLoadBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (LOAD_ERROR.test(error.message)) {
      logger.error('A page could not be loaded', ['ADR-0074'], { error: error.message });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!LOAD_ERROR.test(error.message)) throw error;
    return <PageLoadError />;
  }
}
