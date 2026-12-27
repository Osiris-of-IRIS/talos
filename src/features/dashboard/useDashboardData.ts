// Everything the dashboard shows, loaded once for ring and tiles so their numbers cannot disagree. `ready` only when all of
// it is there: half of the data would show wrong figures. Decision IDs: ADR-0076, ADR-0034, ADR-0055, ADR-0060.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { failedControls } from '@/data/assessedSsp';
import { sspRequirements } from '@/data/sspRequirements';
import { getAllSspGroups } from '@/data/sspGroupRepository';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { useAssessmentPlansStore } from '@/features/assessmentPlans/store';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { usePoamsStore } from '@/features/poams/store';
import { useSspsStore } from '@/features/ssps/store';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { useUserSettings } from '@/shared/useUserSettings';
import { computeAssessmentState } from './assessmentState';
import { computeControlCoverage } from './controlCoverage';

/** `loadSsps: false` for a page that loads the SSPs itself: twice would draw everything twice. `refreshKey`: change it when
 * the page changed a document; the old figures stay until the new ones are there. */
export function useDashboardData({ loadSsps: withSsps = true, refreshKey = 0 } = {}) {
  const { items: ssps, load: loadSsps } = useSspsStore();
  const { items: catalogs, load: loadCatalogs } = useCatalogsStore();
  const { items: plans, load: loadPlans } = useAssessmentPlansStore();
  const { items: results, load: loadResults } = useAssessmentResultsStore();
  const { items: poams, load: loadPoams } = usePoamsStore();
  const months = useUserSettings().assessment.currentForMonths;
  const [index, setIndex] = useState<CatalogIndex | null>(null);
  const [groups, setGroups] = useState<SspGroup[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    // Without groups or catalogs the dashboard still says most of it.
    const failed = (what: string) => (error: unknown) => {
      logger.error('Dashboard data could not be loaded', ['ADR-0076'], { what, error: String(error) });
      return null;
    };
    void Promise.all([
      getAllSspGroups().catch(failed('SSP groups')),
      loadWorkspaceIndex().catch(failed('catalog index')),
      withSsps ? loadSsps() : undefined,
      loadCatalogs(),
      loadPlans(),
      loadResults(),
      loadPoams(),
    ]).then(([loadedGroups, loadedIndex]) => {
      if (!active) return;
      setGroups(loadedGroups ?? []);
      setIndex(loadedIndex);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [refreshKey, withSsps, loadSsps, loadCatalogs, loadPlans, loadResults, loadPoams]);

  // Removed and withdrawn controls are no requirements any more: not counted anywhere here (ADR-0055 §5).
  const requirementsOf = useMemo(() => {
    const all = new Map(ssps.map((s) => [s.uuid, sspRequirements(index, s.artifact)]));
    return (s: StoredArtifact<SystemSecurityPlan>) => all.get(s.uuid);
  }, [ssps, index]);
  const isRequired = useCallback((s: StoredArtifact<SystemSecurityPlan>, controlId: string) => requirementsOf(s)?.isRequired(controlId) ?? true, [requirementsOf]);
  const failed = useMemo(() => failedControls(results, plans, ssps), [results, plans, ssps]);
  const coverage = useMemo(() => computeControlCoverage(ssps, (s, r) => isRequired(s, r.controlId), requirementsOf), [ssps, isRequired, requirementsOf]);
  const today = new Date().toISOString().slice(0, 10);
  const assessment = useMemo(
    () => computeAssessmentState({ ssps, isRequired, requirementsOf, results, plans, poams, months, today }),
    [ssps, isRequired, requirementsOf, results, plans, poams, months, today],
  );
  return { ready, ssps, poams, catalogs, groups, index, requirementsOf, failed, coverage, assessment, months, hasResults: results.length > 0 };
}
