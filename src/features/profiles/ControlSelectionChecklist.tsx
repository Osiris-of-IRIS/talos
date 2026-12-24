/**
 * Source-scoped control checklist: pick a set of control-ids from a resolved catalog's control
 * tree, filterable by id/alt-identifier/title/statement prose. Shared by the profile editor's
 * by-id/exclude inclusion mode (T-201) and the Profile Creation Assistant's step 3b — one
 * checklist, not two (ADR-0032 §3/§5). Withdrawn controls are not offered, but one that was selected when
 * the list opened stays, so it can be deselected (ADR-0055). BSI's attributes narrow the list as well; a filter never
 * changes the selection, the two buttons do that for what is shown (ADR-0097). A page can have it name what the selection requires
 * and lacks.
 */
import { memo, useMemo, useRef, useState } from 'react';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { getControlHeadline, controlMatchesSearch } from '@/models/controlDisplay';
import type { MissingPrerequisites } from '@/data/prerequisites';
import { controlIdKeys, normalizeControlIdKey, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { isWithdrawn } from '@/models/controlDiff';
import { NO_ATTRIBUTE_FILTER, filterByAttributes, type AttributeFilter } from '@/models/controlAttributes';
import { useI18n } from '@/shared/i18n';
import type { Control } from '@/models/control';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { AttributeFilterBar } from '@/features/shared/controlFilter/AttributeFilterBar';
import { MissingPrerequisitesNotice } from './MissingPrerequisitesNotice';
import '@/shared/skipOffscreen.css';
import './controlSelectionChecklist.css';

interface Props {
  controlsById: Map<string, Control>;
  selectedIds: Set<string>;
  onChange: (next: Set<string>) => void;
  dataTestId?: string;
  /** Offer withdrawn controls too: for lists that exclude instead of select. */
  offerWithdrawn?: boolean;
  /** What the selection requires and lacks: named, with a button that selects it (ADR-0097 §11). */
  prerequisites?: MissingPrerequisites;
  /** The list says what to leave out: the prerequisites are those it should not, and the button takes them off it (ADR-0097 §13). */
  excluding?: boolean;
  /** For a page that needs to know the attribute filter; the list keeps it itself otherwise. */
  attributeFilter?: AttributeFilter;
  onAttributeFilterChange?: (next: AttributeFilter) => void;
}

export function ControlSelectionChecklist({
  controlsById,
  selectedIds,
  onChange,
  dataTestId,
  offerWithdrawn = false,
  prerequisites,
  excluding = false,
  attributeFilter,
  onAttributeFilterChange,
}: Props) {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const [initialIds] = useState(selectedIds);
  const [ownAttributeFilter, setOwnAttributeFilter] = useState(NO_ATTRIBUTE_FILTER);
  const count = useRef<HTMLSpanElement>(null);
  const attributes = attributeFilter ?? ownAttributeFilter;

  function toggle(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }
  // Rows are drawn again only when they change: a catalog has 1,000 of them.
  const latestToggle = useRef(toggle);
  latestToggle.current = toggle;
  const [onToggle] = useState(() => (id: string) => latestToggle.current(id));

  function setShown(selected: boolean) {
    const next = new Set(selectedIds);
    for (const [id] of rows) {
      if (selected) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  }

  function settlePrerequisites() {
    const required = (prerequisites?.addable ?? []).map((p) => p.control);
    if (excluding) {
      const keys = new Set(required.flatMap(controlIdKeys));
      onChange(new Set([...selectedIds].filter((id) => !keys.has(normalizeControlIdKey(id)))));
    } else onChange(new Set([...selectedIds, ...required.map((c) => c.id)]));
    // The button is gone then.
    count.current?.focus();
  }

  // Each control exactly once — controlsById dual-keys a control under both its literal id and
  // its `_{uuid}` alt-identifier form for lookup (ADR-0021); a raw `.entries()` iteration here
  // would show (and let a user pick) the same control twice.
  const all = useMemo(() => uniqueCatalogControlEntries(controlsById), [controlsById]);
  const offered = offerWithdrawn
    ? all
    : all.filter(([id, control]) => !isWithdrawn(control) || selectedIds.has(id) || initialIds.has(id));
  const withdrawnCount = all.length - offered.length;
  const result = filterByAttributes(offered.filter(([id, control]) => controlMatchesSearch(id, control, filter)), attributes);
  const rows = result.shown;
  const selectedShown = rows.filter(([id]) => selectedIds.has(id)).length;
  const hiddenSelected = all.filter(([id]) => selectedIds.has(id)).length - selectedShown;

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
      <AttributeFilterBar entries={offered} filter={attributes} onChange={onAttributeFilterChange ?? setOwnAttributeFilter} result={result} />
      <p role="status">
        <span ref={count} tabIndex={-1} data-testid="control-checklist-count">{t('control_checklist_selected_count', { count: selectedIds.size })}</span>
        {hiddenSelected > 0 && (
          <> · <span data-testid="control-checklist-hidden">{t('control_checklist_hidden_count', { count: hiddenSelected })}</span></>
        )}
      </p>
      <p className="control-checklist-actions">
        <button type="button" data-testid="control-checklist-select-shown" disabled={selectedShown === rows.length} onClick={() => setShown(true)}>
          {t('control_checklist_select_shown', { count: rows.length })}
        </button>
        <button type="button" data-testid="control-checklist-deselect-shown" disabled={selectedShown === 0} onClick={() => setShown(false)}>
          {t('control_checklist_deselect_shown', { count: selectedShown })}
        </button>
      </p>
      {prerequisites && (
        <MissingPrerequisitesNotice
          missing={prerequisites}
          excluding={excluding}
          action={
            <button type="button" data-testid="prerequisites-add" onClick={settlePrerequisites}>
              <Icon name="add" /> {t(excluding ? 'prerequisites_keep' : 'prerequisites_add', { count: prerequisites.addable.length })}
            </button>
          }
        />
      )}
      {withdrawnCount > 0 && (
        <p data-testid="control-checklist-withdrawn">
          <small>{t('withdrawn_not_offered', { count: withdrawnCount })}</small>
        </p>
      )}
      <ul data-testid="control-checklist-list">
        {rows.map(([id, control]) => (
          <Row key={id} id={id} control={control} selected={selectedIds.has(id)} onToggle={onToggle} />
        ))}
        {rows.length === 0 && <li data-testid="control-checklist-empty">{t('control_checklist_empty')}</li>}
      </ul>
    </div>
  );
}

const Row = memo(function Row({ id, control, selected, onToggle }: { id: string; control: Control; selected: boolean; onToggle: (id: string) => void }) {
  const { t } = useI18n();
  return (
    <li data-testid="control-checklist-item">
      <label className="control-checklist-row skip-offscreen">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(id)}
          aria-label={t('control_checklist_item_aria', { title: getControlHeadline(control) })}
          data-testid="control-checklist-checkbox"
        />
        <ControlDisplay control={control} />
      </label>
    </li>
  );
});
