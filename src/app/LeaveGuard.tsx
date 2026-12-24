// Asks before a page with unsaved input is left: links, "back", and closing or reloading the tab, where the browser asks in its own
// words. Which input: `useUnsavedChanges`. Needs a data router (ADR-0096 §2). Decision IDs: ADR-0096.
import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Modal } from '@/shared/Modal';
import { forgetUnsavedChanges, hasUnsavedChanges } from '@/shared/unsavedChanges';

export function LeaveGuard() {
  const { t } = useI18n();
  // Tabs and filters are in the address too; they lose nothing.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && hasUnsavedChanges());
  const asking = blocker.state === 'blocked';
  const cameFrom = useRef<Element | null>(null);

  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  const stay = () => {
    blocker.reset?.();
    if (cameFrom.current instanceof HTMLElement || cameFrom.current instanceof SVGElement) cameFrom.current.focus();
  };
  const leave = () => {
    forgetUnsavedChanges();
    blocker.proceed?.();
  };
  return (
    <Modal open={asking} onClose={stay} title={t('leave_title')}>
      <div data-testid="leave-dialog">
        <p>{t('leave_text')}</p>
        <div className="button-row">
          <button
            type="button"
            data-testid="leave-stay"
            ref={(button) => {
              if (!button) return;
              cameFrom.current = document.activeElement;
              button.focus();
            }}
            onClick={stay}
          >
            {t('leave_stay')}
          </button>
          <button type="button" data-testid="leave-go" onClick={leave}>
            {t('leave_go')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
