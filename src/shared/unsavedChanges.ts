/**
 * What was typed and not saved yet (ADR-0096 §1). Pages report the value they would lose; `<LeaveGuard>` asks before it is lost.
 * Nothing is compared while typing, only when somebody leaves: a document can be large.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

interface Report {
  changed: () => boolean;
  forget: () => void;
}
const reports = new Set<Report>();
export const hasUnsavedChanges = (): boolean => [...reports].some((report) => report.changed());
/** Somebody chose to leave without saving. */
export const forgetUnsavedChanges = (): void => reports.forEach((report) => report.forget());

const TOUCH = ['pointerdown', 'keydown', 'input'] as const;

/**
 * Until the user touches the page, every change is the page's own (loading, default creator) and becomes the starting point.
 * Returns what to call once the value is saved, before leaving the page. `stored`: compare with this instead.
 */
export function useUnsavedChanges(value: unknown, stored?: unknown): () => void {
  const now = useRef(value);
  const start = useRef(value);
  const touched = useRef(false);
  // An editor can stay and get the next document, as long as the page after it still loads: that one is a new start.
  const forget = useCallback(() => {
    start.current = now.current;
    touched.current = false;
  }, []);
  useLayoutEffect(() => {
    now.current = value;
    if (stored !== undefined) start.current = stored;
    else if (!touched.current || start.current === null) start.current = value;
  });
  useEffect(() => {
    const touch = () => {
      touched.current = true;
    };
    const report = { changed: () => now.current !== start.current && JSON.stringify(now.current) !== JSON.stringify(start.current), forget };
    for (const type of TOUCH) document.addEventListener(type, touch, true);
    reports.add(report);
    return () => {
      for (const type of TOUCH) document.removeEventListener(type, touch, true);
      reports.delete(report);
    };
  }, [forget]);
  return forget;
}
