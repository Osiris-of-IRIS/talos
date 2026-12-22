// `?ssp=<uuid>` on the lists of results and POA&Ms: only the documents about that SSP. Decision IDs: ADR-0079.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { OscalArtifact } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';

export interface ListFilter<T extends OscalArtifact> {
  /** What the list is limited to. */
  title: string;
  /** Null until it is known: the list then shows nothing rather than everything. */
  matches: ((record: StoredArtifact<T>) => boolean) | null;
}

interface Workspace {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  plans: StoredArtifact<AssessmentPlan>[];
}

/** Undefined without a filter, also when the SSP is not here. `sspOf` must be the same function every time. */
export function useSspFilter<T extends OscalArtifact>(
  sspOf: (artifact: T, workspace: Workspace) => StoredArtifact | undefined,
): ListFilter<T> | undefined {
  const uuid = useSearchParams()[0].get('ssp');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  useEffect(() => {
    if (!uuid) return;
    let active = true;
    Promise.all([
      ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
      ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll(),
    ])
      .then(([ssps, plans]) => active && setWorkspace({ ssps, plans }))
      .catch((error: unknown) => {
        logger.error('The filter by SSP could not be loaded', ['ADR-0079'], { component: 'useSspFilter', error: String(error) });
        if (active) setWorkspace({ ssps: [], plans: [] });
      });
    return () => {
      active = false;
    };
  }, [uuid]);

  return useMemo(() => {
    if (!uuid) return undefined;
    if (!workspace) return { title: '…', matches: null };
    const ssp = workspace.ssps.find((s) => s.uuid === uuid);
    return ssp && { title: ssp.artifact.metadata.title, matches: (record) => sspOf(record.artifact, workspace)?.uuid === uuid };
  }, [uuid, workspace, sspOf]);
}
