// What an SSP's controls can be filtered by: their status, or that nothing is asked of them any more. Decision IDs: ADR-0078, ADR-0055.
import { isNotRequired, type RequirementState } from '@/data/requirementState';
import { controlStatus, type ControlStatus } from '@/models/implementationStatus';
import type { SspImplementedRequirement } from '@/models/ssp';

export const NOT_REQUIRED = 'not-required';
export type FilterStatus = ControlStatus | typeof NOT_REQUIRED;

export const filterStatusOf = (requirement: SspImplementedRequirement, state: RequirementState): FilterStatus =>
  isNotRequired(state) ? NOT_REQUIRED : controlStatus(requirement);
