// What every ring is drawn with: the filled arc, its hatching, and the marks of open items. Decision IDs: ADR-0076, ADR-0078.
import { arcPath, RING, type Arc, type Mark } from './geometry';
import type { RingState } from './state';
import './ring.css';

export function RingMark({ mark, x = 0, y = 0 }: { mark: Mark; x?: number; y?: number }) {
  const shape = { className: `ring-mark ring-mark-${mark.kind}`, 'data-mark': mark.kind };
  const r = mark.count > 1 && mark.kind !== 'unplanned' ? 10 : 5;
  return (
    <>
      {mark.kind === 'overdue' ? (
        <path {...shape} d={`M ${x} ${y - r * 1.4} L ${x + r * 1.4} ${y} L ${x} ${y + r * 1.4} L ${x - r * 1.4} ${y} Z`} />
      ) : (
        <circle {...shape} cx={x} cy={y} r={r} />
      )}
      {r > 5 && (
        <text className="ring-mark-count" x={x} y={y}>
          {mark.count > 99 ? '99+' : mark.count}
        </text>
      )}
    </>
  );
}

/** Pattern for "partial or alternative"; goes into `<defs>`. */
export function RingHatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path className="ring-hatch" d="M 1.5 0 V 6" />
    </pattern>
  );
}

/** Implemented is solid, partial and alternative follow hatched. */
export function RingFill({ state, arc, hatch }: { state: Pick<RingState, 'implemented' | 'partly' | 'total'>; arc: Arc; hatch: string }) {
  const share = (n: number) => (state.total > 0 ? (n / state.total) * (arc.end - arc.start) : 0);
  const implemented = arc.start + share(state.implemented);
  const partly = implemented + share(state.partly);
  return (
    <>
      <path className="ring-track" d={arcPath(RING.radius, arc.start, arc.end)} />
      {state.partly > 0 && <path className="ring-partly" style={{ stroke: `url(#${hatch})` }} pathLength={1} d={arcPath(RING.radius, implemented, partly)} />}
      {state.implemented > 0 && <path className="ring-implemented" pathLength={1} d={arcPath(RING.radius, arc.start, implemented)} />}
    </>
  );
}
