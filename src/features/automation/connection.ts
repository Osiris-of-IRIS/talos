// The one connection of this tab to the companion. Lives outside the page, so that it stays while the user works elsewhere in TALOS.
// The code is kept nowhere. Decision IDs: ADR-0092, ADR-0116.
import { logger } from '@/shared/logger';
import { CompanionError, serveCompanion } from './companion';
import { setCompanionLink } from './chat/providers';
import { isConfirmed } from './chat/store';
import { runOperation } from './operations';
import { rememberCompanion, useAutomation } from './store';

let current: AbortController | null = null;

export type ConnectionProblem = CompanionError['reason'] | 'ended';

/** What a program asks for through the companion. Most send it to a provider, so the user has to have allowed them (ADR-0116 §4). */
export async function runForProgram(operation: string, args: unknown, client: string): Promise<unknown> {
  if (!isConfirmed('programs')) throw new Error('The user has not allowed programs such as this one to read from TALOS. They can do so in TALOS under "Settings" > "Automation" > "Connect".');
  // What may be read is looked up each time: the user can change it while a program is connected.
  return runOperation(operation, args, client || '?', useAutomation.getState().sharing);
}

const linkFailed = (error: unknown) => logger.warn('Models could not be found', ['ADR-0116'], { component: 'automation', error: String(error) });

/** Resolves when connected, or with the problem. */
export function connect(code: string): Promise<ConnectionProblem | null> {
  disconnect();
  const mine = new AbortController();
  current = mine;
  return new Promise((resolve) => {
    serveCompanion({
      code,
      signal: mine.signal,
      run: runForProgram,
      onConnected: (version, link) => {
        setCompanionLink(link).catch(linkFailed);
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
          void setCompanionLink(null);
          useAutomation.setState({ connected: false });
        }
        resolve(problem);
      });
  });
}

export function disconnect(): void {
  current?.abort();
  current = null;
  void setCompanionLink(null);
  useAutomation.setState({ connected: false });
}
