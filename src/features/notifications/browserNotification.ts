/** The browser's own notifications (ADR-0090). Decision IDs: ADR-0090. */
import { logger } from '@/shared/logger';
import { openPage } from '@/shared/openPage';

export const canNotify = (): boolean => typeof globalThis.Notification === 'function';
export const mayNotify = (): boolean => canNotify() && Notification.permission === 'granted';

/** False where a page cannot do it although the browser knows notifications: Android wants a service worker for them. */
export function notify(topic: string, title: string, body: string, path?: string): boolean {
  try {
    // The same tag replaces an older notification instead of adding one.
    const notification = new Notification(title, { body, tag: `talos-${topic}` });
    notification.onclick = () => {
      window.focus();
      if (path) openPage(path);
      notification.close();
    };
    return true;
  } catch (error) {
    logger.warn('Notification could not be shown', ['ADR-0090'], { topic, error: String(error) });
    return false;
  }
}
