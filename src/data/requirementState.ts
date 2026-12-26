/**
 * Is an SSP's implemented requirement still a requirement? (ADR-0055 §3) Decided by control id
 * against the SSP's baseline; `removed` is only claimed when the workspace proves it.
 * Decision IDs: ADR-0055, ADR-0050, ADR-0021.
 */
import type { Control } from '@/models/control';
import { isWithdrawn } from '@/models/controlDiff';
import type { BackMatter } from '@/models/oscalBase';
import { catalogLibraryPathOf, findSourceEntry, normalizeControlIdKey, resolveControl, type CatalogIndex } from './catalogResolution';

export type RequirementState = 'required' | 'withdrawn' | 'removed' | 'unknown';

export interface ResolvedRequirement {
  state: RequirementState;
  /** The control (tailored by the baseline); for `removed` its last known content, if recorded. */
  control?: Control;
  /** Library path of the control's catalog, for the viewer link (ADR-0008). */
  catalogLibraryPath?: string;
}

/** True for a control that no longer asks anything of the system: greyed out, not counted. */
export function isNotRequired(state: RequirementState): boolean {
  return state === 'removed' || state === 'withdrawn';
}

/** Resolves the baseline once and returns the lookup for its controls — one call per SSP, not per control. */
export function requirementStateResolver(
  index: CatalogIndex | null,
  importProfileHref: string | undefined,
  backMatter: BackMatter | undefined,
): (controlId: string) => ResolvedRequirement {
  if (!index) return () => ({ state: 'unknown' });
  const baseline = importProfileHref ? findSourceEntry(index, importProfileHref, backMatter) : undefined;

  const present = (control: Control, libraryPath: string | undefined): ResolvedRequirement => ({
    state: isWithdrawn(control) ? 'withdrawn' : 'required',
    control,
    ...(libraryPath ? { catalogLibraryPath: libraryPath } : {}),
  });

  return (controlId) => {
    if (!controlId.trim()) return { state: 'unknown' };
    const key = normalizeControlIdKey(controlId);
    const inBaseline = baseline?.controlsById.get(key);
    if (baseline && inBaseline) return present(inBaseline, catalogLibraryPathOf(index, baseline, key));
    const lastKnown = baseline?.removedControlsById?.get(key);
    if (lastKnown) return { state: 'removed', control: lastKnown };
    const elsewhere = resolveControl(index, controlId);
    if (elsewhere) return present(elsewhere.control, elsewhere.catalogLibraryPath);
    return { state: baseline?.complete ? 'removed' : 'unknown' };
  };
}
