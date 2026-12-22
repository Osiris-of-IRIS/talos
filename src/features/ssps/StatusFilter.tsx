// Filter of an SSP's controls by status, with counts that add up. Decision IDs: ADR-0078, ADR-0055.
import type { CSSProperties } from 'react';
import { CONTROL_STATUSES } from '@/models/implementationStatus';
import { useI18n } from '@/shared/i18n';
import { STATUS_LOOK } from '@/shared/statusLook';
import { NOT_REQUIRED, type FilterStatus } from './filterStatus';

interface Props {
  /** Of every control of the SSP. */
  statuses: readonly FilterStatus[];
  selected: FilterStatus | null;
  onSelect: (status: FilterStatus | null) => void;
}

export function StatusFilter({ statuses, selected, onSelect }: Props) {
  const { t } = useI18n();
  const count = (status: FilterStatus) => statuses.filter((s) => s === status).length;
  const shown = ([...CONTROL_STATUSES, NOT_REQUIRED] as const).filter((s) => count(s) > 0 || s === selected);
  return (
    <div className="status-filter" role="group" aria-label={t('ssp_filter_aria')} data-testid="ssp-status-filter">
      <button type="button" aria-pressed={selected === null} onClick={() => onSelect(null)}>
        {t('ssp_filter_all')} {statuses.length}
      </button>
      {shown.map((status) => {
        const look = status === NOT_REQUIRED ? null : STATUS_LOOK[status];
        return (
          <button
            key={status}
            type="button"
            aria-pressed={selected === status}
            style={look ? ({ '--status-color': look.color } as CSSProperties) : undefined}
            onClick={() => onSelect(status)}
          >
            <span aria-hidden="true">{look?.symbol ?? '⊘'}</span> {t(look?.labelKey ?? 'requirement_state_removed')} {count(status)}
          </button>
        );
      })}
    </div>
  );
}
