// The figures beside a ring; one can lead to where it comes from. Decision IDs: ADR-0076, ADR-0078.
import { Link } from 'react-router-dom';
import './ringFigures.css';

export interface RingNumber {
  id: string;
  label: string;
  value: string;
  detail: string;
  alarm?: boolean;
  to?: string;
}

export function RingFigures({ numbers }: { numbers: readonly RingNumber[] }) {
  return (
    <dl className="ring-figures">
      {numbers.map(({ id, label, value, detail, alarm = false, to }) => {
        const content = (
          <>
            <strong>{value}</strong> <small>{detail}</small>
          </>
        );
        return (
          <div key={id} data-figure={id} data-alarm={alarm}>
            <dt>{label}</dt>
            <dd data-testid={`ring-figure-${id}`}>
              {to ? (
                <Link to={to} aria-label={`${label}: ${value} ${detail}`}>
                  {content}
                </Link>
              ) : (
                content
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
