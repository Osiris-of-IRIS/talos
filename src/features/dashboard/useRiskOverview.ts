// The risks for the dashboard, from the documents it has loaded already, so that its figures agree. Decision IDs: ADR-0115, ADR-0076.
import { useEffect, useMemo, useState } from 'react';
import { managementDecisions } from '@/data/riskOverview';
import { loadRiskSubjects, riskWorkspace, type RiskSources } from '@/features/risks/riskData';
import { utcToday } from '@/models/day';
import { approvalOf, approvalState, needDigest } from '@/models/managementApproval';
import { methodDigest } from '@/models/riskMethod';
import { logger } from '@/shared/logger';

/** Null until everything is there: half of it would show wrong figures. */
export function useRiskOverview({ ready, ssps, poams, index }: { ready: boolean } & Pick<RiskSources, 'ssps' | 'poams' | 'index'>) {
  const [subjects, setSubjects] = useState<Awaited<ReturnType<typeof loadRiskSubjects>> | null>(null);
  useEffect(() => {
    let active = true;
    loadRiskSubjects()
      .catch((error: unknown) => {
        logger.error('Processes and assets could not be read for the dashboard', ['ADR-0115'], { component: 'dashboard', error: String(error) });
        return { processes: [], assets: [], types: [] };
      })
      .then((loaded) => active && setSubjects(loaded));
    return () => {
      active = false;
    };
  }, []);
  return useMemo(() => {
    if (!ready || !subjects) return null;
    const today = utcToday();
    const risks = riskWorkspace({ ssps, poams, index, ...subjects }, today);
    const { home, method, processes, rows, unmet } = risks;
    const waiting = managementDecisions({
      rows,
      acceptable: method?.acceptable,
      unmet,
      method: home && method && approvalState(approvalOf(home.artifact, 'risk-method'), methodDigest(method), today),
      need: home && processes.length > 0 ? approvalState(approvalOf(home.artifact, 'protection-need'), needDigest(processes), today) : undefined,
    });
    return { risks, waiting };
  }, [ready, ssps, poams, index, subjects]);
}
