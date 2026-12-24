/**
 * Is there a newer release than the one this tab runs (ADR-0090)? The build puts its version into `version.json`; a tab that has
 * been open for days compares it with its own. Same origin, no data is sent. Decision IDs: ADR-0090, ADR-0002.
 */
import { BASE_PATH } from '@/config';
import { logger } from '@/shared/logger';

const RELEASE = /^\d+\.\d+\.\d+$/;

export function isNewerRelease(next: string, current: string): boolean {
  if (!RELEASE.test(next) || !RELEASE.test(current)) return false;
  const [a, b] = [next, current].map((v) => v.split('.').map(Number)) as [number[], number[]];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i]! > b[i]!;
}

/** The newer version, or null: none, or it could not be found out. */
export async function checkRelease(current: string): Promise<string | null> {
  try {
    const response = await fetch(`${BASE_PATH}version.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { version } = (await response.json()) as { version?: unknown };
    return typeof version === 'string' && isNewerRelease(version, current) ? version : null;
  } catch (error) {
    // Offline is normal; the next look comes in an hour.
    logger.info('Release check failed', ['ADR-0090'], { error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}
