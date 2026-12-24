// When a tooltip is there: while the mouse is over its owner (or the tooltip, which stands inside) or the focus is in it, until
// Escape. It is built only then, so a list of 1,000 owners stays small. Decision IDs: ADR-0016 §4.
import { useEffect, useId, useState } from 'react';

export function useTooltip() {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const shown = hovered || focused;

  // The focus can be elsewhere while the mouse is here.
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setHovered(false);
      setFocused(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown]);

  return {
    id,
    shown,
    /** For the element that has the tooltip. */
    owner: {
      'aria-describedby': shown ? id : undefined,
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: () => setFocused(true),
      // Moving on to a link inside fires the focus event again.
      onBlur: () => setFocused(false),
    },
  };
}
