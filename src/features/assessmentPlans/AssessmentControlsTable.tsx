// The table of an assessment plan's controls: objective, methods and where they came from
// (ADR-0057). Read-only on the detail page; with `onEdit`/`onRemove` it is the plan's table editor
// (PO Q10, 2026-11-16). Decision IDs: ADR-0057, ADR-0068, ADR-0016, ADR-0012, ADR-0079.
import { memo, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import {
  AssessmentMethodsField,
  AssessmentObjectiveField,
  AssessmentSourceBadge,
} from '@/features/shared/assessment/AssessmentFields';
import { ControlRef } from '@/features/shared/ControlRef';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import type { Part } from '@/models/control';
import type { AssessmentRow } from '@/data/assessmentPlanGeneration';
import { getReadableId } from '@/models/readableId';

interface Props {
  rows: AssessmentRow[];
  index: CatalogIndex | null;
  /** Both callbacks must be stable (`useCallback`): only the edited row is drawn again. */
  onEdit?: (controlId: string, parts: Part[]) => void;
  onRemove?: (controlId: string) => void;
}

export function AssessmentControlsTable({ rows, index, onEdit, onRemove }: Props) {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const visible = rows.filter(
    (r) =>
      !filter ||
      r.objective.toLowerCase().includes(filter.toLowerCase()) ||
      r.controlId.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div>
      <label>
        {t('ap_controls_filter_label')}{' '}
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          data-testid="ap-controls-filter"
        />
      </label>
      <StackableTable testId="ap-controls-table" columns={[t('ap_col_control'), t('ap_col_objective'), t('ap_col_methods'), t('ap_col_source'), ...(onRemove ? [{ spoken: t('ap_col_actions') }] : [])]}>
        {visible.map((r) => (
          <ControlRow
            key={r.controlId}
            controlId={r.controlId}
            parts={r.parts}
            source={r.source}
            index={index}
            last={rows.length <= 1}
            onEdit={onEdit}
            onRemove={onRemove}
          />
        ))}
      </StackableTable>
    </div>
  );
}

interface RowProps extends Pick<AssessmentRow, 'controlId' | 'parts' | 'source'>, Omit<Props, 'rows'> {
  /** The plan's last control, which cannot be removed. */
  last: boolean;
}

const ControlRow = memo(function ControlRow({ controlId, parts, source, index, last, onEdit, onRemove }: RowProps) {
  const { t } = useI18n();
  const control = index ? resolveControl(index, controlId)?.control : undefined;
  const name = control ? getReadableId(control) : controlId;
  const field = { controlId, name, parts, onChange: onEdit && ((next: Part[]) => onEdit(controlId, next)) };
  return (
    <StackRow data-testid="ap-control-row" data-control-id={controlId}>
      <StackCell label={t('ap_col_control')}>
        <ControlRef reference={controlId} control={control} lookedUp={!!index} />
      </StackCell>
      <StackCell label={t('ap_col_objective')}>
        <AssessmentObjectiveField {...field} />
      </StackCell>
      <StackCell label={t('ap_col_methods')}>
        <AssessmentMethodsField {...field} />
      </StackCell>
      <StackCell label={t('ap_col_source')}>
        <AssessmentSourceBadge source={source} />
      </StackCell>
      {onRemove && (
        <StackCell>
          <button
            type="button"
            data-testid="ap-remove-control"
            disabled={last}
            title={last ? t('ap_remove_last_hint') : undefined}
            aria-label={t('ap_remove_control_aria', { control: name })}
            onClick={() => onRemove(controlId)}
          >
            🗑️
          </button>
        </StackCell>
      )}
    </StackRow>
  );
});
