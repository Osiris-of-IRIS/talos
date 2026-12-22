// Hook: the subjects the tasks of a plan can look at, from its SSP. Decision IDs: ADR-0068.
import { useMemo } from 'react';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { subjectOptions, type SubjectOptions } from '@/models/assessmentSubjects';

/** What the plan's SSP offers; null while it is loading or not in the workspace (then nothing is "missing"). */
export function useSubjectOptions(plan: AssessmentPlan): SubjectOptions | null {
  const ssps = useWorkspaceSsps();
  const { importSsp, backMatter, localDefinitions } = plan;
  return useMemo(() => {
    const ssp = resolvePlanSsp({ importSsp, backMatter } as AssessmentPlan, ssps)?.artifact;
    return ssp ? subjectOptions(ssp, { localDefinitions }) : null;
  }, [importSsp, backMatter, localDefinitions, ssps]);
}
