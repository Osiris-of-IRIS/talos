// The astrolabe ring (ADR-0076): a circle of segments, filled by what is implemented, open items as marks on the rim, the
// name of each segment beside it. SVG, so every segment is a link. No data access. Decision IDs: ADR-0076, ADR-0010.
import { useId, useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { arcPath, labelPlaces, marksOf, percentOf, pointAt, RING, segmentAngles, type Arc, type LabelPlace, type Mark } from './geometry';
import { shareText, shortState, spokenState, type RingSegment, type RingState } from './state';
import './ring.css';

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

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

function Segment({ segment, arc, place, hatch, onPoint }: { segment: RingSegment; arc: Arc; place: LabelPlace; hatch: string; onPoint: (on: boolean) => void }) {
  const { t } = useI18n();
  const width = arc.end - arc.start;
  const middle = (arc.start + arc.end) / 2;
  const share = (n: number) => (segment.total > 0 ? (n / segment.total) * width : 0);
  const implemented = arc.start + share(segment.implemented);
  const partly = implemented + share(segment.partly);
  const marks = marksOf(segment);
  const step = Math.min(6, width / (marks.length + 1));
  const from = pointAt(marks.length > 0 ? RING.rim + 12 : RING.scale + 10, middle);
  const side = place.side === 'right' ? 1 : -1;
  const body: ReactNode = (
    <>
      <title>{segment.note ? `${segment.title} (${segment.note})` : segment.title}</title>
      <path className="ring-hit" d={arcPath((RING.radius + RING.rim) / 2, arc.start, arc.end)} />
      <path className="ring-track" d={arcPath(RING.radius, arc.start, arc.end)} />
      {segment.partly > 0 && <path className="ring-partly" style={{ stroke: `url(#${hatch})` }} pathLength={1} d={arcPath(RING.radius, implemented, partly)} />}
      {segment.implemented > 0 && <path className="ring-implemented" pathLength={1} d={arcPath(RING.radius, arc.start, implemented)} />}
      {marks.map((mark, i) => (
        <RingMark key={i} mark={mark} {...pointAt(RING.rim, middle + (i - (marks.length - 1) / 2) * step)} />
      ))}
      <g className="ring-name">
        <path className="ring-leader" d={`M ${from.x} ${from.y} L ${side * (RING.names - 5)} ${place.y}`} />
        <text className="ring-title" x={side * RING.names} y={place.y - 4} textAnchor={place.side === 'right' ? 'start' : 'end'}>
          {shorten(segment.title, 20)}
        </text>
        <text className="ring-detail" x={side * RING.names} y={place.y + 10} textAnchor={place.side === 'right' ? 'start' : 'end'}>
          {shortState(segment, t)}
        </text>
      </g>
    </>
  );
  const shared = {
    className: 'ring-segment',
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
  ref?: Ref<SVGSVGElement>;
}

export function AstrolabeRing({ segments, overall, label, ref }: Props) {
  const { t } = useI18n();
  const hatch = useId();
  const [pointed, setPointed] = useState<string | null>(null);
  const arcs = segmentAngles(segments.length);
  const places = labelPlaces(arcs);
  const shown = segments.find((s) => s.id === pointed);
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
        <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="ring-hatch" d="M 1.5 0 V 6" />
        </pattern>
      </defs>
      <circle className="ring-scale" r={RING.scale} />
      <path className="ring-scale" d={TICKS} />
      <circle className="ring-scale" r={RING.radius - RING.band / 2 - 5} />
      {segments.map((s, i) => (
        <Segment
          key={s.id}
          segment={s}
          arc={arcs[i]!}
          place={places[i]!}
          hatch={hatch}
          onPoint={(on) => setPointed((now) => (on ? s.id : now === s.id ? null : now))}
        />
      ))}
      <g className="ring-guard" data-live>
        <circle cx="0" cy={-RING.scale} r="9" />
        <circle cx="0" cy={-RING.scale} r="3.5" />
      </g>
      <g data-testid="ring-middle" aria-hidden="true">
        {shown && (
          <text className="ring-middle-title" y="-42">
            {shorten(shown.title, 24)}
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
