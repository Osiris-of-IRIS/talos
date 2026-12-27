// More about a link or a mark while the mouse is over it or the focus on it (ADR-0115 §2). It stands inside its owner, so one can move onto
// it; `useTooltip` says when. What it says must also stand elsewhere: a finger cannot point. Decision IDs: ADR-0115, ADR-0016.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { useTooltip } from './useTooltip';
import './tip.css';

const EDGE = 8;

export function Tip({ tooltip, children }: { tooltip: Pick<ReturnType<typeof useTooltip>, 'id' | 'shown'>; children: ReactNode }) {
  return tooltip.shown ? <Panel id={tooltip.id}>{children}</Panel> : null;
}

function Panel({ id, children }: { id: string; children: ReactNode }) {
  const panel = useRef<HTMLSpanElement>(null);
  // Within the window, and above its owner where there is no room below.
  useLayoutEffect(() => {
    const el = panel.current!;
    const { left, right, bottom, height } = el.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const shift = right > width - EDGE ? width - EDGE - right : left < EDGE ? EDGE - left : 0;
    el.style.translate = `${Math.max(shift, EDGE - left)}px 0`;
    el.dataset.above = String(bottom > window.innerHeight && el.parentElement!.getBoundingClientRect().top > height);
  }, []);
  return (
    <span ref={panel} role="tooltip" id={id} className="tip floating-panel">
      {children}
    </span>
  );
}
