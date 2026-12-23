/**
 * A strip of tabs that may be wider than the window (ADR-0047 §9): the open tab is brought into view, and `data-more` says
 * on which side there is more. Only the strip moves, never the page. Decision IDs: ADR-0047.
 */
import { useLayoutEffect, useRef } from 'react';

function markMore(strip: HTMLElement) {
  const rest = strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
  // Widths are rounded: a single pixel is not "more".
  strip.dataset.more = [strip.scrollLeft > 1 && 'start', rest > 1 && 'end'].filter(Boolean).join(' ');
}

/** Into the middle, but never past the beginning of the tab. */
function show(strip: HTMLElement, tab: HTMLElement) {
  const middle = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  const furthest = Math.max(0, strip.scrollWidth - strip.clientWidth);
  strip.scrollLeft = Math.min(Math.max(0, Math.min(middle, tab.offsetLeft)), furthest);
}

export function useTabStrip(active: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const update = () => {
      const tab = strip.querySelector<HTMLElement>('[aria-selected="true"]');
      if (tab) show(strip, tab);
      markMore(strip);
    };
    const onScroll = () => markMore(strip);
    update();
    strip.addEventListener('scroll', onScroll, { passive: true });
    // The width changes when a phone is turned, that of a tab with its font, language or number.
    const observer = new ResizeObserver(update);
    [strip, ...strip.children].forEach((e) => observer.observe(e));
    return () => {
      strip.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [active]);
  return ref;
}
