// One segment of the astrolabe ring as a small ring of its own, for the page of a document. It repeats what stands beside it
// in words, so it is hidden from screen readers. Decision IDs: ADR-0078, ADR-0076.
import { useId } from 'react';
import { marksOf, percentOf, pointAt, RING, segmentAngles } from './geometry';
import { RingFill, RingHatch, RingMark } from './parts';
import { shareText, type RingState } from './state';

/** Marks are drawn this much larger: the ring is small. */
const MARK_SCALE = 2.2;
const SIZE = 2 * (RING.rim + 18);

/** `state`: null until it is known. */
export function StateRing({ state }: { state: RingState | null }) {
  const hatch = useId();
  const marks = state ? marksOf(state) : [];
  return (
    <svg className="state-ring" data-testid="state-ring" aria-hidden="true" viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}>
      <defs>
        <RingHatch id={hatch} />
      </defs>
      <circle className="ring-scale" r={RING.scale} />
      <RingFill state={state ?? { implemented: 0, partly: 0, total: 0 }} arc={segmentAngles(1)[0]!} hatch={hatch} />
      {marks.map((mark, i) => {
        // At the bottom, from left to right.
        const { x, y } = pointAt(RING.rim - 6, 180 - (i - (marks.length - 1) / 2) * 13);
        return (
          <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${MARK_SCALE})`}>
            <RingMark mark={mark} />
          </g>
        );
      })}
      <text className="ring-middle-value" y="4">
        {state ? shareText(percentOf(state.implemented, state.total)) : '…'}
      </text>
    </svg>
  );
}
