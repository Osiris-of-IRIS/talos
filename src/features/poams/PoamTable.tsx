// The POA&M items table (ADR-0059): in order (prerequisites first, then BSI effort 0, 1–5, none),
// with effort, prerequisites, related controls, owner, due date and status. Read-only on the
// detail page; with `onEdit` it is the POA&M's table editor (PO Q10). Decision IDs: ADR-0059, ADR-0016.
import { useEffect, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { ControlRef } from '@/features/shared/ControlRef';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { getReadableId } from '@/models/readableId';
import type { PoamRow, PoamRowEdit } from '@/data/poamGeneration';
import { POAM_STATUSES, statusKey } from './poamStatus';

/** Kept as typed until the field is left (or Enter): an owner is a party, not one per keystroke. */
function OwnerInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (owner: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (text.trim() !== value) onCommit(text);
  };
  return (
    <input
      list="poam-owners"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
      data-testid="poam-owner"
    />
  );
}

interface Props {
  rows: PoamRow[];
  index: CatalogIndex | null;
  owners?: string[];
  /** Called with only the changed field(s); apply them to the latest draft (`withPoamRowPatch`). */
  onEdit?: (rowKey: string, patch: Partial<PoamRowEdit>) => void;
}

export function PoamTable({ rows, index, owners = [], onEdit }: Props) {
  const { t } = useI18n();
  const [hideClosed, setHideClosed] = useState(false);
  const visible = rows.filter((r) => !hideClosed || r.status !== 'closed');
  const ref = (id: string) => (
    <ControlRef
      key={id}
      reference={id}
      control={index ? resolveControl(index, id)?.control : undefined}
      lookedUp={!!index}
    />
  );
  return (
    <div>
      <label>
        <input
          type="checkbox"
          checked={hideClosed}
          onChange={(e) => setHideClosed(e.target.checked)}
          data-testid="poam-hide-closed"
        />{' '}
        {t('poam_hide_closed')}
      </label>
      <datalist id="poam-owners">
        {owners.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <table className="ap-controls" data-testid="poam-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t('ap_col_control')}</th>
            <th>{t('poam_col_finding')}</th>
            <th>{t('poam_col_effort')}</th>
            <th>{t('poam_col_prerequisites')}</th>
            <th>{t('poam_col_owner')}</th>
            <th>{t('poam_col_due')}</th>
            <th>{t('poam_col_status')}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => {
            const control = index ? resolveControl(index, r.controlId)?.control : undefined;
            const name = control ? getReadableId(control) : r.controlId;
            const edit = (patch: Partial<PoamRowEdit>) => onEdit?.(r.key, patch);
            return (
              <tr
                key={r.controlId}
                data-testid="poam-row"
                data-control-id={r.controlId}
                data-status={r.status}
              >
                <td>{rows.indexOf(r) + 1}</td>
                <td>{ref(r.controlId)}</td>
                <td>
                  <strong>{r.title}</strong>
                  <MarkupView value={r.evidence} label={t('poam_col_finding')} />
                </td>
                <td data-testid="poam-effort">{r.effort ?? '—'}</td>
                <td>
                  {r.prerequisites.length > 0 && (
                    <span data-testid="poam-prerequisites">
                      {t('poam_after')} {r.prerequisites.map(ref)}
                    </span>
                  )}
                  {r.cyclic && <small title={t('poam_cyclic_hint')}> ⚠️ {t('poam_cyclic')}</small>}
                  {r.related.length > 0 && (
                    <small data-testid="poam-related">
                      <br />
                      {t('poam_related')} {r.related.map(ref)}
                    </small>
                  )}
                </td>
                <td>
                  {onEdit ? (
                    <OwnerInput
                      label={t('poam_owner_aria', { control: name })}
                      value={r.owner}
                      onCommit={(owner) => edit({ owner })}
                    />
                  ) : (
                    r.owner || '—'
                  )}
                </td>
                <td>
                  {onEdit ? (
                    <input
                      type="date"
                      aria-label={t('poam_due_aria', { control: name })}
                      value={r.due}
                      onChange={(e) => edit({ due: e.target.value })}
                      data-testid="poam-due"
                    />
                  ) : (
                    r.due || '—'
                  )}
                </td>
                <td>
                  {onEdit ? (
                    <select
                      aria-label={t('poam_status_aria', { control: name })}
                      value={r.status}
                      onChange={(e) => edit({ status: e.target.value })}
                      data-testid="poam-status"
                    >
                      {POAM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t(statusKey(s))}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={`ar-state poam-status--${r.status}`}
                      data-testid="poam-status-view"
                    >
                      {t(statusKey(r.status))}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
