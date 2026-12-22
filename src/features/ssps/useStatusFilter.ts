// The status an SSP's controls are filtered by, kept in the address. Decision IDs: ADR-0078.
import { useSearchParams } from 'react-router-dom';
import { isControlStatus } from '@/models/implementationStatus';
import { NOT_REQUIRED, type FilterStatus } from './filterStatus';

const PARAM = 'status';

/** The status in the address; null for all, also when nobody knows it. */
export function useStatusFilter(): [FilterStatus | null, (status: FilterStatus | null) => void] {
  const [search, setSearch] = useSearchParams();
  const value = search.get(PARAM) ?? undefined;
  const select = (status: FilterStatus | null) =>
    setSearch(
      (now) => {
        const next = new URLSearchParams(now);
        if (status) next.set(PARAM, status);
        else next.delete(PARAM);
        return next;
      },
      { replace: true },
    );
  return [value === NOT_REQUIRED || isControlStatus(value) ? value : null, select];
}
