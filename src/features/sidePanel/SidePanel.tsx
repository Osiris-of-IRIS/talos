// The panel on the right and its button in the top bar (ADR-0113). What it shows is loaded when it opens. Decision IDs: ADR-0113, ADR-0074, ADR-0082.
import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { IconButton } from '@/shared/icon/IconButton';
import { usePanel } from './usePanel';
import './sidePanel.css';

const PanelContent = lazy(() => import('./PanelContent').then((m) => ({ default: m.PanelContent })));
const TOGGLE = 'side-panel-toggle';

export function PanelToggle() {
  const { t } = useI18n();
  const { page, open, setOpen } = usePanel();
  if (!page) return null;
  const label = t(open ? 'panel_close' : 'panel_open');
  return (
    <IconButton icon="panel" label={label} id={TOGGLE} className="theme-toggle" data-testid={TOGGLE} aria-expanded={open} onClick={() => setOpen(!open)} />
  );
}

export function SidePanel() {
  const { t } = useI18n();
  const { page, open, over, setOpen, closeOver, leavePage } = usePanel();
  const { pathname } = useLocation();

  // On the way to a page.
  useEffect(() => leavePage, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- closes what lies over the page one leaves

  const close = () => {
    setOpen(false);
    document.getElementById(TOGGLE)?.focus();
  };
  useEffect(() => {
    if (!over) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog above it closes first.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.modal-overlay')) return;
      closeOver();
      document.getElementById(TOGGLE)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps -- closeOver only writes a module variable

  if (!page || !open) return null;
  return (
    <>
      {over && <div className="side-panel-backdrop" data-testid="side-panel-backdrop" onClick={close} />}
      <aside className="side-panel" data-testid="side-panel" data-over={over} aria-label={t('panel_title')}>
        <div className="side-panel-head">
          <strong>{t('panel_title')}</strong>
          <IconButton icon="close" label={t('panel_close')} onClick={close} />
        </div>
        <Suspense fallback={<p>{t('common_loading')}</p>}>
          <PanelContent page={page} />
        </Suspense>
      </aside>
    </>
  );
}
