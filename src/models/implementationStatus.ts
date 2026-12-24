/**
 * The implementation status of controls: read and written on by-components as OSCAL's native `implementation-status`, and
 * reduced to one status per control. Pure. Decision IDs: ADR-0078, ADR-0044, ADR-0034.
 */
import type { Control, Part } from './control';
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

const isDone = (status: string) => status === 'implemented' || status === 'alternative';

/** "Not applicable" counts once somebody said why: in the remarks of the status or in the description (ADR-0098 §3). */
export const lacksReason = (bc: ByComponent): boolean =>
  getImplementationStatus(bc) === 'not-applicable' && !getImplementationStatusRemarks(bc)?.trim() && !bc.description?.trim();

/** The items of a statement that ask for something of their own: ids of its innermost items. */
function statementItems(parts: readonly Part[] | undefined): { id: string; within: string[] }[] {
  const walk = (list: readonly Part[], within: string[]): { id: string; within: string[] }[] =>
    list.flatMap((part) => {
      const path = part.id ? [...within, part.id] : within;
      const inner = walk((part.parts ?? []).filter((p) => p.name === 'item'), path);
      return inner.length > 0 ? inner : part.id ? [{ id: part.id, within: path }] : [];
    });
  return walk((parts ?? []).filter((p) => p.name === 'statement'), []);
}

/**
 * Reduces what an implemented-requirement says to a single coverage bucket (ADR-0034), for the control as a whole and for
 * its statements. When only some statements are described, it is at most partial (ADR-0098 §4); `control` tells which there are.
 */
export function controlStatus(requirement: SspImplementedRequirement, control?: Control): ControlStatus {
  const whole: ByComponent[] = requirement.byComponents ?? [];
  const described = (requirement.statements ?? []).filter((s) => (s.byComponents ?? []).length > 0);
  const byComponents = [...whole, ...described.flatMap((s) => s.byComponents!)];
  const statuses = byComponents
    .filter((bc) => !lacksReason(bc))
    .map((bc) => getImplementationStatus(bc))
    .filter((s): s is string => s !== undefined);

  if (statuses.length === 0) return 'unspecified';
  if (byComponents.every((bc) => getImplementationStatus(bc) === 'not-applicable')) return byComponents.some(lacksReason) ? 'unspecified' : 'not-applicable';

  const informative = statuses.filter((s) => s !== 'not-applicable' && s in COMPLETENESS_ORDER);
  if (informative.length === 0) return 'unspecified';

  const worst = informative.reduce((worstSoFar, s) =>
    COMPLETENESS_ORDER[s]! < COMPLETENESS_ORDER[worstSoFar]! ? s : worstSoFar,
  );
  if (isDone(worst) && whole.length === 0) {
    const ids = new Set(described.map((s) => s.statementId));
    if (statementItems(control?.parts).some((item) => !item.within.some((id) => ids.has(id)))) return 'partial';
  }
  return worst as ControlStatus;
}

/** Does it meet the control? "Alternative" does, but not beside a component that is only partial: `controlStatus` names just one. */
export function isMet(requirement: SspImplementedRequirement, control?: Control): boolean {
  const all = [...(requirement.byComponents ?? []), ...(requirement.statements ?? []).flatMap((s) => s.byComponents ?? [])];
  return isDone(controlStatus(requirement, control)) && !all.some((bc) => getImplementationStatus(bc) === 'partial');
}
