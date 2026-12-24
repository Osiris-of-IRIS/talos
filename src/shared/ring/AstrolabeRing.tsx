// The astrolabe ring (ADR-0076): a circle of segments, filled by what is implemented, open items as marks on the rim, the
// name of each segment beside it. SVG, so every segment is a link. No data access. Decision IDs: ADR-0076, ADR-0010.
import { useId, useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { arcPath, labelPlaces, marksOf, percentOf, pointAt, RING, segmentAngles, type Arc, type LabelPlace } from './geometry';
import { RingFill, RingHatch, RingMark } from './parts';
import { shortenNames } from '../shortenMiddle';
import { shareText, shortState, spokenState, type RingSegment, type RingState } from './state';
import './ring.css';

function Segment({ segment, name, arc, place, hatch, onPoint }: { segment: RingSegment; name: string; arc: Arc; place: LabelPlace; hatch: string; onPoint: (on: boolean) => void }) {
  const { t } = useI18n();
  const middle = (arc.start + arc.end) / 2;
  const marks = marksOf(segment);
  const step = Math.min(6, (arc.end - arc.start) / (marks.length + 1));
  const from = pointAt(marks.length > 0 ? RING.rim + 12 : RING.scale + 10, middle);
  const side = place.side === 'right' ? 1 : -1;
  const body: ReactNode = (
    <>
      <title>{segment.note ? `${segment.title} (${segment.note})` : segment.title}</title>
      <path className="ring-hit" d={arcPath((RING.radius + RING.rim) / 2, arc.start, arc.end)} />
      <RingFill state={segment} arc={arc} hatch={hatch} />
      {marks.map((mark, i) => (
        <RingMark key={i} mark={mark} {...pointAt(RING.rim, middle + (i - (marks.length - 1) / 2) * step)} />
      ))}
      <g className="ring-name">
        <path className="ring-leader" d={`M ${from.x} ${from.y} L ${side * (RING.names - 5)} ${place.y}`} />
        <text className="ring-title" x={side * RING.names} y={place.y - 4} textAnchor={place.side === 'right' ? 'start' : 'end'}>
          {name}
        </text>
        <text className="ring-detail" x={side * RING.names} y={place.y + 10} textAnchor={place.side === 'right' ? 'start' : 'end'}>
          {shortState(segment, t)}
        </text>
      </g>
    </>
  );
  const shared = {
    className: 'ring-segment',
    'data-segment': segment.id,
    'aria-label': spokenState(segment, t),
    onPointerEnter: () => onPoint(true),
    onPointerLeave: () => onPoint(false),
  };
  return segment.to ? (
    <Link {...shared} to={segment.to} onFocus={() => onPoint(true)} onBlur={() => onPoint(false)}>
      {body}
    </Link>
  ) : (
    <g {...shared} role="img">
      {body}
    </g>
  );
}

/** Tick marks of the scale: every 5°, a long one every 30°, as in the starchart. */
const TICKS = Array.from({ length: 72 }, (_, i) => {
  const [a, b] = [pointAt(RING.scale, i * 5), pointAt(RING.scale + (i % 6 === 0 ? 8 : 4), i * 5)];
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} L ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}).join(' ');

interface Props {
  segments: readonly RingSegment[];
  /** All of them together, for the middle. */
  overall: RingState;
  label: string;
  /** The light that circles the ring: on the dashboard only (ADR-0076 §4, ADR-0081). */
  guard?: boolean;
  ref?: Ref<SVGSVGElement>;
}

export function AstrolabeRing({ segments, overall, label, guard = true, ref }: Props) {
  const { t } = useI18n();
  const hatch = useId();
  const [pointed, setPointed] = useState<string | null>(null);
  const arcs = segmentAngles(segments.length);
  const places = labelPlaces(arcs);
  const titles = segments.map((s) => s.title);
  const names = shortenNames(titles, 20);
  const shownAt = segments.findIndex((s) => s.id === pointed);
  const shown = segments[shownAt];
  const middle = shown ?? overall;
  return (
    <svg
      ref={ref}
      className="ring"
      data-testid="ring"
      role="group"
      aria-label={label}
      viewBox={`${-RING.width / 2} ${-RING.height / 2} ${RING.width} ${RING.height}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <RingHatch id={hatch} />
      </defs>
      <circle className="ring-scale" r={RING.scale} />
      <path className="ring-scale" d={TICKS} />
      <circle className="ring-scale" r={RING.radius - RING.band / 2 - 5} />
      {segments.map((s, i) => (
        <Segment
          key={s.id}
          segment={s}
          name={names[i]!}
          arc={arcs[i]!}
          place={places[i]!}
          hatch={hatch}
          onPoint={(on) => setPointed((now) => (on ? s.id : now === s.id ? null : now))}
        />
      ))}
      {guard && (
        <g className="ring-guard" data-live>
          <circle cx="0" cy={-RING.scale} r="9" />
          <circle cx="0" cy={-RING.scale} r="3.5" />
        </g>
      )}
      <g data-testid="ring-middle" aria-hidden="true">
        {shown && (
          <text className="ring-middle-title" y="-42">
            {shortenNames(titles, 24)[shownAt]}
          </text>
        )}
        <text className="ring-middle-value" y="0">
          {shareText(percentOf(middle.implemented, middle.total))}
        </text>
        <text className="ring-middle-label" y="34">
          {t('ring_implemented')}
        </text>
      </g>
    </svg>
  );
}
