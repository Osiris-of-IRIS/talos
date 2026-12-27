/**
 * Puts SSPs into a group and takes them out, from the page of the groups (ADR-0037 §3a). Each change is made on the SSP as stored now, so that
 * nothing written meanwhile is lost; one that is already as wanted is left alone and gets no new version. Decision IDs: ADR-0037, ADR-0072.
 */
import type { SystemSecurityPlan } from '@/models/ssp';
import { ArtifactRepository } from './artifactRepository';
import { getSspGroupIds, setSspGroupIds } from './sspGroupMembership';

/** `wanted`: by uuid of the SSP, whether it shall belong to the group. Returns how many were written. */
export async function saveGroupMembers(groupUuid: string, wanted: ReadonlyMap<string, boolean>): Promise<number> {
  const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  let written = 0;
  for (const [uuid, belongs] of wanted) {
    const record = await repo.get(uuid);
    if (!record) continue; // deleted meanwhile
    const groups = getSspGroupIds(record.artifact);
    if (groups.includes(groupUuid) === belongs) continue;
    const ssp = structuredClone(record.artifact);
    setSspGroupIds(ssp, belongs ? [...groups, groupUuid] : groups.filter((g) => g !== groupUuid));
    await repo.update(uuid, ssp);
    written++;
  }
  return written;
}
