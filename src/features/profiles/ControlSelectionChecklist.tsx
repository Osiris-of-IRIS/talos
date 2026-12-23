/**
 * Source-scoped control checklist: pick a set of control-ids from a resolved catalog's control
 * tree, filterable by id/alt-identifier/title/statement prose. Shared by the profile editor's
 * by-id/exclude inclusion mode (T-201) and the Profile Creation Assistant's step 3b — one
 * checklist, not two (ADR-0032 §3/§5). Withdrawn controls are not offered, but one that was selected when
 * the list opened stays, so it can be deselected (ADR-0055).
 */
import { useState } from 'react';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { getControlHeadline, controlMatchesSearch } from '@/models/controlDisplay';
import { uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { isWithdrawn } from '@/models/controlDiff';
import { useI18n } from '@/shared/i18n';
import type { Control } from '@/models/control';
import { Field } from '@/shared/form/Field';
import './controlSelectionChecklist.css';

interface Props {
  controlsById: Map<string, Control>;
  selectedIds: Set<string>;
  onChange: (next: Set<string>) => void;
  dataTestId?: string;
  /** Offer withdrawn controls too: for lists that exclude instead of select. */
  offerWithdrawn?: boolean;
}

export function ControlSelectionChecklist({ controlsById, selectedIds, onChange, dataTestId, offerWithdrawn = false }: Props) {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const [initialIds] = useState(selectedIds);

  function toggle(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  // Each control exactly once — controlsById dual-keys a control under both its literal id and
  // its `_{uuid}` alt-identifier form for lookup (ADR-0021); a raw `.entries()` iteration here
  // would show (and let a user pick) the same control twice.
  const all = uniqueCatalogControlEntries(controlsById);
  const offered = offerWithdrawn
    ? all
    : all.filter(([id, control]) => !isWithdrawn(control) || selectedIds.has(id) || initialIds.has(id));
  const withdrawnCount = all.length - offered.length;
  const rows = offered.filter(([id, control]) => controlMatchesSearch(id, control, filter));

  return (
    <div data-testid={dataTestId ?? 'control-selection-checklist'}>
      <Field label={t('control_checklist_filter_label')}>
        <input
          type="search"
          aria-label={t('control_checklist_filter_aria')}
          data-testid="control-checklist-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </Field>
      <p data-testid="control-checklist-count">
        {t('control_checklist_selected_count', { count: selectedIds.size })}
      </p>
      {withdrawnCount > 0 && (
        <p data-testid="control-checklist-withdrawn">
          <small>{t('withdrawn_not_offered', { count: withdrawnCount })}</small>
        </p>
      )}
      <ul data-testid="control-checklist-list">
        {rows.map(([id, control]) => (
          <li key={id} data-testid="control-checklist-item">
            <label className="control-checklist-row">
              <input
                type="checkbox"
                checked={selectedIds.has(id)}
                onChange={() => toggle(id)}
                aria-label={t('control_checklist_item_aria', { title: getControlHeadline(control) })}
                data-testid="control-checklist-checkbox"
              />
              <ControlDisplay control={control} />
            </label>
          </li>
        ))}
        {rows.length === 0 && <li data-testid="control-checklist-empty">{t('control_checklist_empty')}</li>}
      </ul>
    </div>
  );
}
