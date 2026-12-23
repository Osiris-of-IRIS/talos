// A group as a star cluster: one star per control, hollow if it is withdrawn, in the colour of its practice. The text beside it
// says the same, so it is hidden from screen readers. Decision IDs: ADR-0080, ADR-0010.
import type { PracticeFocus } from '@/models/practice';
import { clusterRadius, starPaths } from '@/shared/starCluster';
import './groupStars.css';

interface Props {
  stars: readonly boolean[];
  scale: number;
  /** Of the largest group beside this one: the names begin at the same place. */
  largest: number;
  focus?: PracticeFocus;
}

export function GroupStars({ stars, scale, largest, focus }: Props) {
  const { active, withdrawn, radius } = starPaths(stars, scale);
  const [width, height] = [2 * clusterRadius(largest, scale) + 2, 2 * radius + 2];
  return (
    <span className="group-stars-place" style={{ width }}>
      {stars.length > 0 && (
        <svg className="group-stars" data-testid="group-stars" data-focus={focus} aria-hidden="true" width={width} height={height} viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}>
          {active && <path className="group-star" d={active} />}
          {withdrawn && <path className="group-star-withdrawn" d={withdrawn} />}
        </svg>
      )}
    </span>
  );
}
