// The one connection of this tab to the companion. Lives outside the page, so that it stays while the user works elsewhere in TALOS.
// The code is kept nowhere. Decision IDs: ADR-0092.
import { logger } from '@/shared/logger';
import { CompanionError, serveCompanion } from './companion';
import { runOperation } from './operations';
import { rememberCompanion, useAutomation } from './store';

let current: AbortController | null = null;

export type ConnectionProblem = CompanionError['reason'] | 'ended';

/** Resolves when connected, or with the problem. */
export function connect(code: string): Promise<ConnectionProblem | null> {
  disconnect();
  const mine = new AbortController();
  current = mine;
  return new Promise((resolve) => {
    serveCompanion({
      code,
      signal: mine.signal,
      // What may be read is looked up each time: the user can change it while a program is connected.
      run: (operation, args, client) => runOperation(operation, args, client || '?', useAutomation.getState().sharing),
      onConnected: (version) => {
        useAutomation.setState({ connected: true, companion: { version, seen: new Date().toISOString() } });
        rememberCompanion(version).catch((error: unknown) => logger.warn('Companion could not be remembered', ['ADR-0092'], { component: 'automation', error: String(error) }));
        logger.info('Companion connected', ['ADR-0092'], { component: 'automation', version });
        resolve(null);
      },
    })
      .then(
        () => 'ended' as const,
        (error: unknown) => (error instanceof CompanionError ? error.reason : 'ended'),
      )
      .then((problem) => {
        if (current === mine) {
          current = null;
          useAutomation.setState({ connected: false });
        }
        resolve(problem);
      });
  });
}

export function disconnect(): void {
  current?.abort();
  current = null;
  useAutomation.setState({ connected: false });
}
