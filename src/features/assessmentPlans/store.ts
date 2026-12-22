// Assessment Plans workspace store. Decision IDs: ADR-0002, ADR-0004, ADR-0057.
import { createArtifactStore } from '@/features/shared/createArtifactStore';
import type { AssessmentPlan } from '@/models/assessmentPlan';

export const useAssessmentPlansStore = createArtifactStore<AssessmentPlan>(
  'assessmentPlan',
  'assessment plan',
);
