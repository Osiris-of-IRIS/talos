/**
 * The implementation status of controls: read and written on by-components as OSCAL's native `implementation-status`, and
 * reduced to one status per control. Pure. Decision IDs: ADR-0078, ADR-0044, ADR-0034.
 */
import type { ByComponent, SspImplementedRequirement } from './ssp';

export const IMPLEMENTATION_STATUS_VALUES = [
  'planned',
  'implemented',
  'partial',
  'alternative',
  'not-applicable',
] as const;
export type ImplementationStatus = (typeof IMPLEMENTATION_STATUS_VALUES)[number];

/** The by-component's native `implementation-status.state` (T-113, ADR-0044). Usually one of
 * IMPLEMENTATION_STATUS_VALUES; an uploaded document may carry another value (`allow-other`). */
export function getImplementationStatus(bc: ByComponent): string | undefined {
  return bc.implementationStatus?.state || undefined;
}

/** The by-component's `implementation-status.remarks` (PO Q2, 2026-12-07). */
export function getImplementationStatusRemarks(bc: ByComponent): string | undefined {
  return bc.implementationStatus?.remarks || undefined;
}

/** Without the field (OSCAL requires `state`, so a status without one is not kept). */
function withoutImplementationStatus(bc: ByComponent): ByComponent {
  const rest = { ...bc };
  delete rest.implementationStatus;
  return rest;
}

/**
 * Set the state, keeping existing remarks; `undefined` removes the whole field, remarks included
 * (OSCAL requires `state`).
 */
export function setImplementationStatus(bc: ByComponent, state: ImplementationStatus | undefined): ByComponent {
  if (!state) return withoutImplementationStatus(bc);
  return { ...bc, implementationStatus: { ...bc.implementationStatus, state } };
}

/** Set the remarks; blank removes them. Without a state nothing is stored (the UI disables the field). */
export function setImplementationStatusRemarks(bc: ByComponent, remarks: string): ByComponent {
  if (!bc.implementationStatus?.state) return bc;
  const status = { ...bc.implementationStatus };
  if (remarks.trim()) status.remarks = remarks;
  else delete status.remarks;
  return { ...bc, implementationStatus: status };
}

/** The status of a control as a whole: OSCAL's five and `unspecified`. In the order charts and filters show them. */
export const CONTROL_STATUSES = [
  'unspecified',
  'planned',
  'alternative',
  'partial',
  'implemented',
  'not-applicable',
] as const;
export type ControlStatus = (typeof CONTROL_STATUSES)[number];

export const isControlStatus = (state: string | undefined): state is ControlStatus => (CONTROL_STATUSES as readonly (string | undefined)[]).includes(state);

/** Worst-wins order for statuses that carry real completeness information (ADR-0034). */
const COMPLETENESS_ORDER: Partial<Record<string, number>> = {
  planned: 0,
  alternative: 1,
  partial: 2,
  implemented: 3,
};

/** Reduces one implemented-requirement's by-components to a single coverage bucket (ADR-0034). */
export function controlStatus(requirement: SspImplementedRequirement): ControlStatus {
  const byComponents: ByComponent[] = requirement.byComponents ?? [];
  const statuses = byComponents
    .map((bc) => getImplementationStatus(bc))
    .filter((s): s is string => s !== undefined);

  if (statuses.length === 0) return 'unspecified';
  if (statuses.every((s) => s === 'not-applicable')) return 'not-applicable';

  const informative = statuses.filter((s) => s !== 'not-applicable' && s in COMPLETENESS_ORDER);
  if (informative.length === 0) return 'unspecified';

  const worst = informative.reduce((worstSoFar, s) =>
    COMPLETENESS_ORDER[s]! < COMPLETENESS_ORDER[worstSoFar]! ? s : worstSoFar,
  );
  return worst as ControlStatus;
}
