/**
 * What a re-run in "update" mode does with `system-characteristics` (ADR-0053 §3a): what the user typed stays, what nobody
 * edited follows the asset. A description counts as untouched while it is still the text of the asset (kept in the
 * inventory item) or the name of the system. Pure. Decision IDs: ADR-0053, ADR-0026.
 */
import type { SystemCharacteristics, SystemSecurityPlan } from '@/models/ssp';

/** The name still is the one the bootstrap gave: title and system name are the same, or the title was never set. */
export function hasGeneratedName({ metadata, systemCharacteristics }: SystemSecurityPlan): boolean {
  return !metadata.title.trim() || metadata.title === systemCharacteristics?.systemName;
}

export function mergeSystemCharacteristics(ssp: SystemSecurityPlan, generated: SystemCharacteristics): SystemCharacteristics {
  const current = ssp.systemCharacteristics;
  if (!current) return generated;
  const untouched = ['', current.systemName, ...(ssp.systemImplementation?.inventoryItems ?? []).map((i) => i.description)];
  const types = current.systemInformation?.informationTypes ?? [];
  const known = new Set(types.map((i) => i.title));
  const boundary = current.authorizationBoundary;
  return {
    ...current,
    ...generated,
    systemName: hasGeneratedName(ssp) ? generated.systemName : current.systemName,
    description: untouched.includes(current.description ?? '') ? generated.description : current.description,
    props: [...(current.props ?? []).filter((p) => !generated.props?.some((g) => g.name === p.name && g.ns === p.ns)), ...(generated.props ?? [])],
    systemInformation: {
      ...current.systemInformation,
      informationTypes: [...types, ...generated.systemInformation.informationTypes.filter((i) => !known.has(i.title))],
    },
    status: current.status?.state ? current.status : generated.status,
    authorizationBoundary: boundary?.description?.trim() ? boundary : { ...boundary, ...generated.authorizationBoundary },
  };
}
