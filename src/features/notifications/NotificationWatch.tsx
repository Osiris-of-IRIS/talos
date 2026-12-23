// Runs the watch for news while a notification is switched on (ADR-0090). Draws nothing. Decision IDs: ADR-0090, ADR-0074.
import { useEffect, useRef } from 'react';
import { useI18n } from '@/shared/i18n';
import { useUserSettings } from '@/shared/useUserSettings';

export function NotificationWatch() {
  const { t } = useI18n();
  const translate = useRef(t);
  useEffect(() => {
    translate.current = t;
  });
  const { appUpdates, overdue } = useUserSettings().notifications;
  useEffect(() => {
    if (!appUpdates && !overdue) return;
    let stop: (() => void) | undefined;
    let left = false;
    void import('./watch').then(
      ({ startWatch }) => {
        if (!left) stop = startWatch({ appUpdates, overdue }, (key, params) => translate.current(key, params));
      },
      () => undefined, // no longer on the server: the next page that loads says so
    );
    return () => {
      left = true;
      stop?.();
    };
  }, [appUpdates, overdue]);
  return null;
}
