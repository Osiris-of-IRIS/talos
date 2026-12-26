/**
 * What a re-run in "update" mode does with `system-characteristics` (ADR-0053 §3a): what the user typed stays, what nobody
 * edited follows the asset. A description counts as untouched while it is still the text of the asset (kept in the
 * inventory item) or the name of the system. An information type is known by its name or uuid. Pure. Decision IDs: ADR-0053, ADR-0026, ADR-0108.
 */
import type { SystemCharacteristics, SystemSecurityPlan } from '@/models/ssp';

/** The name still is the one the bootstrap gave: title and system name are the same, or the title was never set. */
export function hasGeneratedName({ metadata, systemCharacteristics }: SystemSecurityPlan): boolean {
  return !metadata.title.trim() || metadata.title === systemCharacteristics?.systemName;
}

/** `elsewhere`: names of information types that have an SSP of their own now; they go if nobody described them here (ADR-0108 §6). */
export function mergeSystemCharacteristics(ssp: SystemSecurityPlan, generated: SystemCharacteristics, elsewhere: readonly string[] = []): SystemCharacteristics {
  const current = ssp.systemCharacteristics;
  if (!current) return generated;
  const untouched = ['', current.systemName, ...(ssp.systemImplementation?.inventoryItems ?? []).map((i) => i.description)];
  const planned = generated.systemInformation.informationTypes;
  const types = (current.systemInformation?.informationTypes ?? [])
    .filter((i) => !(elsewhere.includes(i.title) && i.description === i.title))
    .map((i) => {
      const uuid = i.uuid ?? planned.find((p) => p.title === i.title)?.uuid;
      return uuid ? { ...i, uuid } : i;
    });
  const known = new Set(types.flatMap((i) => [i.title, i.uuid]));
  const boundary = current.authorizationBoundary;
  return {
    ...current,
    ...generated,
    systemName: hasGeneratedName(ssp) ? generated.systemName : current.systemName,
    description: untouched.includes(current.description ?? '') ? generated.description : current.description,
    props: [...(current.props ?? []).filter((p) => !generated.props?.some((g) => g.name === p.name && g.ns === p.ns)), ...(generated.props ?? [])],
    systemInformation: {
      ...current.systemInformation,
      informationTypes: [...types, ...planned.filter((i) => !known.has(i.title) && !(i.uuid && known.has(i.uuid)))],
    },
    status: current.status?.state ? current.status : generated.status,
    authorizationBoundary: boundary?.description?.trim() ? boundary : { ...boundary, ...generated.authorizationBoundary },
  };
}
