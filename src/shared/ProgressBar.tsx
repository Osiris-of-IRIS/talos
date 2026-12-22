// A share as a small bar with its number in words beside it; the bar itself says nothing more. Same colours and hatching
// as the ring. Decision IDs: ADR-0077, ADR-0076.
import './progressBar.css';

interface Props {
  done: number;
  /** Begun: hatched, after the done part. */
  partly?: number;
  total: number;
  text: string;
}

export function ProgressBar({ done, partly = 0, total, text }: Props) {
  const width = (n: number) => ({ width: `${(n / total) * 100}%` });
  return (
    <span className="progress" data-testid="progress">
      {total > 0 && (
        <span className="progress-bar" aria-hidden="true">
          {done > 0 && <span data-part="done" style={width(done)} />}
          {partly > 0 && <span data-part="partly" style={width(partly)} />}
        </span>
      )}
      <small>{text}</small>
    </span>
  );
}
