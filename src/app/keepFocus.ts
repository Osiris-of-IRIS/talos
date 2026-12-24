/**
 * The keyboard focus between pages (ADR-0096 §3). A page that goes takes the focus with it, and a keyboard or screen reader would
 * start again at the top. A new page starts at its heading; "back" and "forward" return to where one left. Only for those who use
 * the keyboard: after a click nothing moves.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** How to find an element again after its page was drawn anew. */
export interface Place {
  selector: string;
  /** Among all that fit the selector: a page can lead to the same place twice. */
  index: number;
}

/** Longer than a page needs to load its data; then the search ends. */
const LONGEST_MS = 5000;
/** Nothing has changed on the page for this long: what is not there now will not come. */
const QUIET_MS = 400;

export function placeOf(element: Element): Place | null {
  const by = ['href', 'data-testid', 'id'].find((name) => element.getAttribute(name));
  if (!by) return null;
  const selector = `${element.tagName.toLowerCase()}[${by}=${JSON.stringify(element.getAttribute(by))}]`;
  return { selector, index: [...document.querySelectorAll(selector)].indexOf(element) };
}

/** While the next page loads, React keeps the one before in the document, hidden. */
const isShown = (element: Element) => !element.closest('[style*="display: none"]');
const heading = () => [...document.querySelectorAll<HTMLElement>('main h1')].find(isShown);

/** Exactly that one: while a page loads, the same link in the sidebar is there first. */
const find = ({ selector, index }: Place) => [...document.querySelectorAll<HTMLElement>(selector)].filter(isShown)[index];

function focusHeading(): void {
  const target = heading();
  if (!target) return;
  target.tabIndex = -1;
  target.focus();
}

/** Focus the place once it is there, or the heading when the page is ready without it. Returns how to stop. */
function goTo(place: Place | null): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    const target = place && find(place);
    if (target) {
      stop();
      target.focus();
      return;
    }
    clearTimeout(quiet);
    if (heading()) quiet = setTimeout(giveUp, place ? QUIET_MS : 0);
  };
  const giveUp = () => {
    stop();
    // A page that has put the focus somewhere itself knows better.
    if (!document.activeElement?.closest('main')) focusHeading();
  };
  const observer = new MutationObserver(look);
  const longest = setTimeout(giveUp, LONGEST_MS);
  const stop = () => {
    observer.disconnect();
    clearTimeout(quiet);
    clearTimeout(longest);
    for (const type of ['keydown', 'pointerdown']) document.removeEventListener(type, stop, true);
  };
  // Who does something meanwhile is somewhere already.
  for (const type of ['keydown', 'pointerdown']) document.addEventListener(type, stop, true);
  observer.observe(document.body, { childList: true, subtree: true });
  look();
  return stop;
}

export function useKeepFocus(): void {
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const byKeyboard = useRef(false);
  const last = useRef<Place | null>(null);
  const left = useRef(new Map<string, Place>());
  const before = useRef({ key, pathname });
  const stop = useRef<() => void>(undefined);

  useEffect(() => {
    const keyboard = () => {
      byKeyboard.current = true;
    };
    const pointer = () => {
      byKeyboard.current = false;
    };
    const focus = ({ target }: Event) => {
      last.current = target instanceof Element ? placeOf(target) : null;
    };
    // A screen reader presses without a key: such a click has no count.
    const click = (event: MouseEvent) => {
      if (event.detail === 0) keyboard();
      const pressed = event.target instanceof Element ? event.target.closest('a, button') : null;
      if (pressed) last.current = placeOf(pressed);
    };
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('click', click, true);
    };
  }, []);

  useEffect(() => {
    const from = before.current;
    if (from.key === key) return;
    before.current = { key, pathname };
    if (last.current) left.current.set(from.key, last.current);
    // Within a page its own parts take care of the focus (ADR-0076 §6); a page that writes its tab into the address stops no search.
    if (from.pathname === pathname) return;
    stop.current?.();
    stop.current = byKeyboard.current ? goTo(type === 'POP' ? (left.current.get(key) ?? null) : null) : undefined;
  }, [key, pathname, type]);
  useEffect(() => () => stop.current?.(), []);
}
