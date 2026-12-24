// A table for pages that must also fit a phone: where there is little room each row becomes a block, its cells one below the
// other with the name of their column. Roles are explicit because a browser drops the implicit ones once CSS changes
// `display`. Decision IDs: ADR-0079.
import type { ComponentProps, ReactNode } from 'react';
import './stackableTable.css';

interface Props {
  testId: string;
  columns: readonly (string | { spoken: string; control?: ReactNode })[];
  /**
   * For short columns: becomes blocks on a phone only. The first cell is a checkbox and stands beside the others, or, with
   * `named`, says what the row is about and becomes the title of its block.
   */
  compact?: boolean | 'named';
  /** Shown above the blocks only, in place of what the header holds. */
  whenStacked?: ReactNode;
  children: ReactNode;
}

/** `columns`: names; `{ spoken }` for one that needs no visible name, with a `control` that stands there instead. The rows are `<StackRow>`s of `<StackCell>`s. */
export function StackableTable({ testId, columns, compact = false, whenStacked, children }: Props) {
  const layout = ['stackable-frame', compact && 'stackable-frame--compact', compact === 'named' && 'stackable-frame--named'];
  return (
    <div className={layout.filter(Boolean).join(' ')}>
      {whenStacked && <div className="stackable-when-stacked">{whenStacked}</div>}
      <table className="stackable" role="table" data-testid={testId}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((c) =>
              typeof c === 'string' ? (
                <th key={c} role="columnheader">
                  {c}
                </th>
              ) : (
                <th key={c.spoken} role="columnheader">
                  {c.control ?? <span className="sr-only">{c.spoken}</span>}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}

export function StackRow(props: ComponentProps<'tr'>) {
  return <tr role="row" {...props} />;
}

/** `label`: the name of its column, if it has a visible one. */
export function StackCell({ label, ...props }: ComponentProps<'td'> & { label?: string }) {
  return <td role="cell" data-label={label} {...props} />;
}
