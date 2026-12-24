/**
 * "Update existing" merge for bootstrap re-runs (ADR-0053 §3; PO decisions 2026-11-16 Q7,
 * 2026-12-13 Q3). The generator writes each implemented-requirement as uuid + control-id only, so
 * anything else on a stored requirement was entered by hand and must survive a re-run.
 *
 * Rules, by control-id:
 *  - a baseline control with a stored requirement keeps that requirement unchanged (uuid,
 *    by-components with their implementation-status, remarks, set-parameters, …);
 *  - a baseline control without one gets the generated requirement;
 *  - a stored requirement whose control left the baseline is kept (after the baseline controls,
 *    reported in `keptControlIds`) if it has hand-entered content, otherwise removed;
 *  - a stored requirement whose control was withdrawn is kept as it is, with or without content; it is
 *    neither removed nor reported (ADR-0055: it is only not added);
 *  - only the first stored requirement per control-id is matched; further duplicates follow the
 *    rule above;
 *  - a non-blank stored description and the control-implementation's own set-parameters are kept.
 *
 * Pure: inputs are never mutated; kept requirements are the stored objects themselves.
 * Complexity O(n + m) over stored and planned requirements.
 */
import { isBootstrapRole } from './assignResponsibilities';
import type { SspControlImplementation, SspImplementedRequirement } from '@/models/ssp';

export interface MergeResult {
  controlImplementation: SspControlImplementation;
  /** Controls no longer in the baseline that were kept because they hold hand-entered content. */
  keptControlIds: string[];
  /** Controls no longer in the baseline that were removed (nothing hand-entered). */
  removedControlIds: string[];
}

const nonEmpty = (v: readonly unknown[] | undefined): boolean => (v?.length ?? 0) > 0;

/** True when a requirement carries anything beyond what the generator writes (uuid + control-id). */
export function hasHandEnteredContent(ir: SspImplementedRequirement): boolean {
  return (
    Boolean(ir.remarks?.trim()) ||
    nonEmpty(ir.byComponents) ||
    nonEmpty(ir.statements) ||
    // A value that goes with a role of the last run is of that run too (ADR-0099 §5).
    (nonEmpty(ir.setParameters) && !ir.responsibleRoles?.some(isBootstrapRole)) ||
    Boolean(ir.responsibleRoles?.some((r) => !isBootstrapRole(r))) ||
    nonEmpty(ir.links) ||
    nonEmpty(ir.props)
  );
}

export function mergeControlImplementation(
  existing: SspControlImplementation | undefined,
  planned: SspControlImplementation,
  withdrawnControlIds: readonly string[] = [],
): MergeResult {
  const stored = existing?.implementedRequirements ?? [];
  const firstByControl = new Map<string, SspImplementedRequirement>();
  for (const ir of stored)
    if (!firstByControl.has(ir.controlId)) firstByControl.set(ir.controlId, ir);

  const used = new Set<SspImplementedRequirement>();
  const merged = planned.implementedRequirements.map((generated) => {
    const match = firstByControl.get(generated.controlId);
    if (!match) return generated;
    used.add(match);
    return match;
  });

  const withdrawn = new Set(withdrawnControlIds);
  const keptControlIds: string[] = [];
  const removedControlIds: string[] = [];
  for (const ir of stored) {
    if (used.has(ir)) continue;
    if (withdrawn.has(ir.controlId)) {
      merged.push(ir);
    } else if (hasHandEnteredContent(ir)) {
      merged.push(ir);
      keptControlIds.push(ir.controlId);
    } else {
      removedControlIds.push(ir.controlId);
    }
  }

  const description = existing?.description?.trim() ? existing.description : planned.description;
  return {
    controlImplementation: {
      ...planned,
      description,
      ...(existing?.setParameters ? { setParameters: existing.setParameters } : {}),
      implementedRequirements: merged,
    },
    keptControlIds,
    removedControlIds,
  };
}
