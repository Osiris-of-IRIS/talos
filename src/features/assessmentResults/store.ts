// Assessment Results workspace store. Decision IDs: ADR-0002, ADR-0004, ADR-0058.
import { createArtifactStore } from '@/features/shared/createArtifactStore';
import type { AssessmentResults } from '@/models/assessmentResults';

export const useAssessmentResultsStore = createArtifactStore<AssessmentResults>(
  'assessmentResults',
  'assessment results',
);
