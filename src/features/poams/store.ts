// POA&M workspace store. Decision IDs: ADR-0002, ADR-0004, ADR-0059.
import { createArtifactStore } from '@/features/shared/createArtifactStore';
import type { PlanOfActionAndMilestones } from '@/models/poam';

export const usePoamsStore = createArtifactStore<PlanOfActionAndMilestones>(
  'planOfActionAndMilestones',
  'POA&M',
);
