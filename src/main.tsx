// TALOS entry point. Decision IDs: ADR-0002, ADR-0020, ADR-0039, ADR-0041, ADR-0074, ADR-0094.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { App, createAppRouter } from './app/App';
import { renderBootError } from './app/bootError';
import { TALOS_CONFIG, validateConfig } from './config';
import { logger } from './shared/logger';
import { installGlobalErrorLogging } from './app/globalErrorLogging';
import { loadUserSettings, getUserSettings } from './data/userSettingsStore';
import { applyThemeToDocument } from './shared/theme';
import { loadStartLanguage } from './shared/locales';
import { keepQuietly } from './data/persistence';

/** Boot waits at most this long for the stored user settings (first paint in the right theme and
 * language); after that it renders with defaults and the settings apply live once read (ADR-0041). */
const SETTINGS_BOOT_WAIT_MS = 1500;

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('TALOS: #root element not found in index.html');
}

const configErrors = validateConfig(TALOS_CONFIG);
if (configErrors.length > 0) {
  logger.error('Invalid runtime configuration — halting boot', ['ADR-0002'], {
    errors: configErrors,
  });
  renderBootError(rootEl, configErrors);
} else {
  installGlobalErrorLogging(window, logger);
  logger.info('TALOS boot', ['ADR-0002']);
  // User settings are validated (and migrated) on boot; an invalid or unreadable record never
  // halts boot — the store falls back to defaults and logs it (ADR-0041).
  void Promise.race([
    loadUserSettings(),
    new Promise((resolve) => setTimeout(resolve, SETTINGS_BOOT_WAIT_MS)),
  ])
    .then(() => {
      applyThemeToDocument(getUserSettings().theme);
      return loadStartLanguage(getUserSettings().language); // only the texts the user reads (ADR-0074)
    })
    .then(
      () => {
        const router = createAppRouter();
        createRoot(rootEl).render(
          <StrictMode>
            <App router={router} />
          </StrictMode>,
        );
        keepQuietly().catch((error: unknown) => logger.warn('Workspace could not be counted', ['ADR-0094'], { error: String(error) }));
      },
      () =>
        renderBootError(
          rootEl,
          ['The texts of the app could not be loaded. Check the connection and reload the page.'],
          'TALOS failed to start',
        ),
    );
}
