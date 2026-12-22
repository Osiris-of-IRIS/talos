// Memoized ADR-0043 identity groups of a list (for <IdentityBadge>). Decision IDs: ADR-0043.
import { useMemo } from 'react';
import { groupByIdentity, type IdentityRecord } from '@/models/artifactIdentity';

/** For each record with a twin, the other records of the same document. */
export function useIdentityGroups<R extends IdentityRecord>(items: readonly R[]): Map<string, R[]> {
  return useMemo(() => groupByIdentity(items), [items]);
}
