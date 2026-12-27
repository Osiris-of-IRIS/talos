// The pieces every tab of the dashboard is made of (ADR-0115 §2): a card with its explanation behind a button, a figure, a bar of parts,
// rows of such bars, and switches. Decision IDs: ADR-0115, ADR-0077, ADR-0079.
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Popover } from '@/shared/Popover';
import { Tip } from '@/shared/Tip';
import { useTooltip } from '@/shared/useTooltip';
import './dashboard.css';

interface CardProps {
  title: string;
  testId?: string;
  /** What the numbers mean and what they leave out. */
  info?: ReactNode;
  /** Switches, beside the title. */
  actions?: ReactNode;
  /** Title and content side by side, for a short list. */
  strip?: boolean;
  children: ReactNode;
}

export function Card({ title, testId, info, actions, strip = false, children }: CardProps) {
  const { t } = useI18n();
  const id = useId();
  return (
    <section className="dash-card" data-strip={strip || undefined} aria-labelledby={id} data-testid={testId}>
      <div className="dash-card-head">
        <h2 id={id}>{title}</h2>
        {actions}
        {info && (
          <div className="dash-about">
            <Popover name={`${testId ?? 'card'}-info`} label={<Icon name="help" />} spoken={t('dashboard_info', { about: title })}>
              {() => <div className="dash-info">{info}</div>}
            </Popover>
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

export function Figure({ label, value, detail, to, alarm = false, more, testId }: { label: string; value: string | number; detail: string; to: string; alarm?: boolean; more?: ReactNode; testId: string }) {
  const tooltip = useTooltip();
  return (
    <Link to={to} className="dash-card dash-figure" data-alarm={alarm} data-testid={testId} {...tooltip.owner}>
      <small>{label}</small>
      <strong>{value}</strong>
      <small>{detail}</small>
      {more && <Tip tooltip={tooltip}>{more}</Tip>}
    </Link>
  );
}

/** How a part looks. `partly` is hatched as in the ring; `rest` is what nobody has done yet. */
export type PartLook = 'done' | 'partly' | 'base' | 'failed' | 'old' | 'rest';
export interface Part {
  look: PartLook;
  label: string;
  value: number;
}

const Swatch = ({ look }: { look: PartLook }) => <span className="dash-swatch" data-look={look} aria-hidden="true" />;

/** Says nothing by itself: the words stand beside it. */
const Bar = ({ parts }: { parts: readonly Part[] }) => (
  <span className="dash-bar" aria-hidden="true">
    {parts.filter((p) => p.value > 0).map((p) => (
      <span key={p.look} data-look={p.look} style={{ flexGrow: p.value }} />
    ))}
  </span>
);

/** One large bar, with its numbers in the legend. */
export function TotalBar({ parts, label, testId }: { parts: readonly Part[]; label: string; testId: string }) {
  return (
    <div className="dash-total" role="group" aria-label={label} data-testid={testId}>
      <Bar parts={parts} />
      <ul className="dash-legend">
        {parts.map((p) => (
          <li key={p.look} data-look={p.look}>
            <Swatch look={p.look} /> <strong>{p.value}</strong> {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface BarRow {
  key: string;
  name: string;
  to: string;
  parts: readonly Part[];
  /** At the end of the row. */
  value: string;
  /** Beside the numbers, when one points at it. */
  more?: string;
}

function Row({ row }: { row: BarRow }) {
  const tooltip = useTooltip();
  const said = row.parts.filter((p) => p.value > 0).map((p) => `${p.value} ${p.label}`);
  return (
    <li>
      <Link to={row.to} aria-label={[`${row.name}: ${row.value}`, ...said, row.more].filter(Boolean).join(', ')} data-testid="dash-row" {...tooltip.owner}>
        <span className="dash-row-name">{row.name}</span>
        <Bar parts={row.parts} />
        <strong>{row.value}</strong>
        <Tip tooltip={tooltip}>
          <strong>{row.name}</strong>
          {row.parts.map((p) => (
            <span key={p.look} className="dash-tip-part">
              <Swatch look={p.look} /> <b>{p.value}</b> {p.label}
            </span>
          ))}
          {row.more && <small>{row.more}</small>}
        </Tip>
      </Link>
    </li>
  );
}

/** `rows`: those that need attention first; from `shown` on they are behind a button. `longNames`: more room for them. */
export function BarRows({ rows, testId, shown = 8, longNames = false }: { rows: readonly BarRow[]; testId: string; shown?: number; longNames?: boolean }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="dash-rows" data-long={longNames || undefined} data-testid={testId}>
        {(all ? rows : rows.slice(0, shown)).map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ul>
      {rows.length > shown && (
        <p className="dash-more">
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} data-testid={`${testId}-all`}>
            {all ? t('dashboard_show_fewer') : t('dashboard_show_all', { count: rows.length })}
          </button>
        </p>
      )}
    </>
  );
}

/** One of a few views. */
export function Switch<T extends string>({ label, options, value, onChange, testId }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; testId: string }) {
  return (
    <div className="dash-switch" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} data-testid={`${testId}-${o.id}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Every number as text, for those who want to compare or cannot point at a bar. */
export function TableButton({ name, open, label, onToggle }: { name: string; open: boolean; label?: string; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <span data-testid={name}>
      <button type="button" aria-pressed={open} onClick={onToggle} data-testid={`${name}-toggle`}>
        {label ?? t('dashboard_as_table')}
      </button>
    </span>
  );
}
