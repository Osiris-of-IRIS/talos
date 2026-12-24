// How an SSP stands, for its page: the dashboard's numbers of this one SSP, its baseline and its groups. `null` until all of
// it is loaded. Decision IDs: ADR-0078, ADR-0076, ADR-0064.
import { useEffect, useMemo, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { resolveSspImportProfile, type SspImportProfileResolution } from '@/data/talosRules';
import { sspPostures, type SspPosture } from '@/features/dashboard/posture';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';
import { logger } from '@/shared/logger';

export interface SspState {
  posture: SspPosture;
  /** `YYYY-MM-DD`, '' for never. */
  lastAssessed: string;
  /** Uuids of the documents the numbers come from. */
  documents: { results: string[]; poams: string[] };
  baseline: SspImportProfileResolution;
  /** Titles. */
  groups: string[];
  /** Controls of the baseline this SSP lacks, all of them, and what is above the level it needs (ADR-0098). */
  missing: readonly Control[];
  additional: { implemented: number; total: number };
}

/** `refreshKey`: change it when the SSP or something it builds on changed. */
export function useSspState(uuid: string, refreshKey: number): SspState | null {
  const { ready, ssps, groups, requirementsOf, coverage, assessment } = useDashboardData({ refreshKey });
  const [profiles, setProfiles] = useState<StoredArtifact<Profile>[] | null>(null);
  useEffect(() => {
    let active = true;
    ArtifactRepository.forType<Profile>('profile')
      .getAll()
      .then((all) => active && setProfiles(all))
      .catch((error: unknown) => logger.error('Profiles could not be loaded', ['ADR-0078'], { component: 'useSspState', error: String(error) }));
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return useMemo(() => {
    const record = ssps.find((s) => s.uuid === uuid);
    if (!ready || !profiles || !record) return null;
    const posture = sspPostures([record], coverage, assessment)[0]!;
    const row = assessment.bySsp.find((r) => r.uuid === uuid);
    return {
      posture,
      lastAssessed: row?.lastAssessed ?? '',
      documents: row?.documents ?? { results: [], poams: [] },
      baseline: resolveSspImportProfile(record.artifact.importProfile, record.artifact.backMatter, profiles, record.identity?.libraryPath),
      groups: groups.filter((g) => posture.groups.includes(g.uuid)).map((g) => g.title),
      missing: requirementsOf(record)?.missing ?? [],
      additional: coverage.bySsp.find((r) => r.uuid === uuid)?.additional ?? { implemented: 0, total: 0 },
    };
  }, [ready, ssps, uuid, profiles, requirementsOf, coverage, assessment, groups]);
}
