// The state of every SSP as the dashboard's ring shows it, for other pages. Decision IDs: ADR-0077, ADR-0076.
import { useMemo } from 'react';
import { sspPostures, type SspPosture } from './posture';
import { useDashboardData } from './useDashboardData';

/** By uuid; null until everything it is made of is loaded. The page loads the SSPs. */
export function useSspPostures(): ReadonlyMap<string, SspPosture> | null {
  const { ready, ssps, coverage, assessment } = useDashboardData({ loadSsps: false });
  return useMemo(
    () => (ready ? new Map(sspPostures(ssps, coverage, assessment).map((p) => [p.uuid, p])) : null),
    [ready, ssps, coverage, assessment],
  );
}
