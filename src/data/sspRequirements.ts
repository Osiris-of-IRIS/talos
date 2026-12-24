/**
 * What an SSP has to meet, for every figure and list (ADR-0098): which of its requirements still apply, which are only
 * additional at its protection need, and which controls of its baseline it lacks. One call per SSP, then lookups.
 * Decision IDs: ADR-0098, ADR-0055.
 */
import { isAdditional, isHighNeed } from '@/models/protectionNeed';
import { activeControlEntries } from '@/models/controlDiff';
import { controlStatus, type ControlStatus } from '@/models/implementationStatus';
import type { Control } from '@/models/control';
import type { SspImplementedRequirement, SystemSecurityPlan } from '@/models/ssp';
import { findSourceEntry, normalizeControlIdKey, uniqueCatalogControlEntries, type CatalogIndex } from './catalogResolution';
import { isNotRequired, requirementStateResolver, type ResolvedRequirement } from './requirementState';

export interface SspRequirements {
  resolve(controlId: string): ResolvedRequirement;
  isRequired(controlId: string): boolean;
  /** Not counted in the main figures: above the level this system needs. */
  isAdditional(controlId: string): boolean;
  statusOf(requirement: SspImplementedRequirement): ControlStatus;
  /** Controls the baseline asks for and the SSP does not have, in the order of the baseline; without withdrawn ones. */
  missing: readonly Control[];
  /** Those of them that count. */
  missingCounted: readonly Control[];
}

export function sspRequirements(index: CatalogIndex | null, ssp: SystemSecurityPlan): SspRequirements {
  const href = ssp.importProfile?.href;
  const resolve = requirementStateResolver(index, href, ssp.backMatter);
  const high = isHighNeed(ssp.systemCharacteristics?.securitySensitivityLevel);
  const additional = (control: Control | undefined) => control !== undefined && isAdditional(control, high);
  const baseline = index && href ? findSourceEntry(index, href, ssp.backMatter) : undefined;
  const has = new Set((ssp.controlImplementation?.implementedRequirements ?? []).map((r) => baseline?.controlsById.get(normalizeControlIdKey(r.controlId))));
  const missing = baseline
    ? activeControlEntries(uniqueCatalogControlEntries(baseline.controlsById)).flatMap(([, control]) => (has.has(control) ? [] : [control]))
    : [];
  return {
    resolve,
    isRequired: (controlId) => !isNotRequired(resolve(controlId).state),
    isAdditional: (controlId) => additional(resolve(controlId).control),
    statusOf: (requirement) => controlStatus(requirement, resolve(requirement.controlId).control),
    missing,
    missingCounted: missing.filter((control) => !additional(control)),
  };
}
