/**
 * Whether the panel is open (ADR-0113 §3). Beside the page on a large screen, as the user left it (a setting); over the page on a small one, until
 * the way to another page. The button in the top bar and the panel share this state. Decision IDs: ADR-0113, ADR-0041.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { updateUserSettings } from '@/data/userSettingsStore';
import { useUserSettings } from '@/shared/useUserSettings';
import { panelPageOf } from './panelPage';

/** Sidebar, the widest page (1280 px) and the panel, as in sidePanel.css. */
const WIDE = '(min-width: 1900px)';

let over = false;
const listeners = new Set<() => void>();
const setOver = (next: boolean) => {
  over = next;
  listeners.forEach((l) => l());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** A link promised what is in the panel: it is open on the page it leads to. */
let expected = false;
export function openPanelOnNextPage(): void {
  expected = true;
  void updateUserSettings((s) => ({ ...s, views: { ...s.views, sidePanel: true } }));
}

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia?.(WIDE).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    const onChange = () => {
      setWide(query.matches);
      setOver(false);
    };
    query?.addEventListener?.('change', onChange);
    return () => query?.removeEventListener?.('change', onChange);
  }, []);
  return wide;
}

export function usePanel() {
  const { pathname } = useLocation();
  const { views } = useUserSettings();
  const wide = useWide();
  const isOver = useSyncExternalStore(subscribe, () => over);
  const page = panelPageOf(pathname);
  const open = page !== null && (wide ? views.sidePanel : isOver);
  return {
    page,
    open,
    /** Over the page, with the page behind it dimmed. */
    over: open && !wide,
    setOpen(next: boolean) {
      if (wide) void updateUserSettings((s) => ({ ...s, views: { ...s.views, sidePanel: next } }));
      else setOver(next);
    },
    closeOver: () => setOver(false),
    /** On the way to another page. */
    leavePage() {
      setOver(expected);
      expected = false;
    },
  };
}
