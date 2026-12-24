// The network between the assets, drawn over the drawing (ADR-0091): faint as a whole, bright and moving for the chosen asset.
// Positions are read from the page after each layout. Only for the eye; the panel lists the connections. Decision IDs: ADR-0091.
import { useLayoutEffect, useRef, useState } from 'react';

interface Line {
  key: string;
  d: string;
  bright: boolean;
}

/** Over the element it stands in. `redraw`: anything that changes with the layout. */
export function Connections({ connections, chosen, redraw }: { connections: readonly [string, string][]; chosen: string | null; redraw: unknown }) {
  const [drawing, setDrawing] = useState<{ width: number; height: number; lines: Line[] }>({ width: 0, height: 0, lines: [] });

  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    // Found from here: a ref of the parent is not set yet when this first runs.
    const element = svg.current?.parentElement;
    if (!element) return;
    const measure = () => {
      const frame = element.getBoundingClientRect();
      const places = new Map<string, { x: number; y: number }>();
      for (const e of element.querySelectorAll<HTMLElement>('[data-asset]')) {
        const id = e.dataset.asset!;
        if (places.has(id)) continue; // an application on several systems: the first one
        // At the icon, so that the lines leave the names readable.
        const r = e.getBoundingClientRect();
        places.set(id, { x: r.left - frame.left + Math.min(16, r.width / 2), y: r.top - frame.top + r.height / 2 });
      }
      const lines = connections.flatMap(([a, b]): Line[] => {
        const [from, to] = [places.get(a), places.get(b)];
        if (!from || !to) return [];
        const middle = (from.y + to.y) / 2;
        return [{ key: `${a} ${b}`, d: `M${from.x} ${from.y}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`, bright: a === chosen || b === chosen }];
      });
      setDrawing({ width: frame.width, height: element.scrollHeight, lines: lines.sort((x, y) => Number(x.bright) - Number(y.bright)) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [connections, chosen, redraw]);

  return (
    <svg ref={svg} className="arch-lines" width={drawing.width} height={drawing.height} aria-hidden="true" data-testid="arch-lines">
      {drawing.lines.map((l) => (
        <path key={l.key} d={l.d} className={l.bright ? 'arch-line arch-line--bright' : 'arch-line'} />
      ))}
    </svg>
  );
}
