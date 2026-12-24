/**
 * Asks the browser to keep the workspace when it runs out of space (ADR-0094). Without it, data of a site is "best effort" and may be
 * deleted. It protects from nothing else: not from clearing the browser data. Most browsers decide by themselves, by how much a site is
 * used, so TALOS asks at each start until they agree. Firefox asks the user, so there it waits for a click.
 * Decision IDs: ADR-0094, ADR-0004.
 */
import { logger } from '@/shared/logger';
import { countWorkspace } from './workspaceCounts';

const asksTheUser = () => /firefox/i.test(navigator.userAgent);

/** null: this browser does not say. */
export async function isKept(): Promise<boolean | null> {
  try {
    return (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    return null;
  }
}

/** Whether the browser agreed. */
export async function askToKeep(): Promise<boolean> {
  try {
    const agreed = (await navigator.storage?.persist?.()) ?? false;
    logger.info('Browser asked to keep the data', ['ADR-0094'], { component: 'persistence', agreed });
    return agreed;
  } catch (error) {
    logger.warn('Browser could not be asked to keep the data', ['ADR-0094'], { component: 'persistence', error: String(error) });
    return false;
  }
}

/** At the start: only if the browser shows no question for it, and there is something to keep. */
export async function keepQuietly(): Promise<void> {
  if (asksTheUser() || (await isKept()) !== false) return;
  const { counts, assets } = await countWorkspace();
  if (assets > 0 || Object.values(counts).some((n) => n > 0)) await askToKeep();
}
