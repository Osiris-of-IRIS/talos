// A button with a panel below it. Closes on Escape and on a click elsewhere. Decision IDs: ADR-0075.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import './popover.css';

interface Props {
  /** `data-testid` of the panel; the button's is `<name>-toggle`. */
  name: string;
  label: ReactNode;
  /** For a label that is only a symbol: spoken, and as a tooltip. It has no arrow then. */
  spoken?: string;
  children: (close: () => void) => ReactNode;
}

export function Popover({ name, label, spoken, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <div ref={root} className="popover-anchor" onKeyDown={(e) => e.key === 'Escape' && open && close()}>
      <button ref={button} type="button" aria-expanded={open} aria-label={spoken} title={spoken} data-testid={`${name}-toggle`} onClick={() => setOpen(!open)}>
        {label}{!spoken && (open ? ' ▴' : ' ▾')}
      </button>
      {open && (
        <div className="popover floating-panel" data-testid={name}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
