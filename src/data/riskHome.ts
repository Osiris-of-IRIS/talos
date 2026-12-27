/**
 * Where the method for risks and the register live (ADR-0114 §1): the SSP that has a method, else that of the ISMS. Its newest POA&M holds the
 * risks. Decision IDs: ADR-0114, ADR-0053, ADR-0101.
 */
import type { BusinessProcess } from '@/models/businessProcess';
import { approvalOf, approvalState, needDigest, type ApprovedContent } from '@/models/managementApproval';
import { methodDigest, methodOf, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { BOOTSTRAP_OF_ALL, TALOS_PROP, getTalosProp } from '@/models/talosProps';
import { ArtifactRepository } from './artifactRepository';
import type { StoredArtifact } from './db';
import { inOrderMade } from './latestFindings';

type Ssp = StoredArtifact<SystemSecurityPlan>;

/** Undefined: there is no SSP of the ISMS, and the user has not chosen another one. */
export function riskHome(ssps: readonly Ssp[]): Ssp | undefined {
  const isIsms = (s: Ssp) => getTalosProp(s.artifact.systemCharacteristics?.props, TALOS_PROP.bootstrapSource) === BOOTSTRAP_OF_ALL.isms;
  const all = inOrderMade(ssps);
  const withMethod = all.filter((s) => methodOf(s.artifact));
  return withMethod.find(isIsms) ?? withMethod[0] ?? all.find(isIsms);
}

/** The institution's method; undefined as long as BSI's scales are used. */
export async function loadRiskMethod(): Promise<RiskMethod | undefined> {
  const home = riskHome(await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll());
  return home && methodOf(home.artifact);
}

/** The method and the protection need, where an approval was given and does not hold any more; each once for the same reason. */
export function endedContentApprovals(home: SystemSecurityPlan | undefined, processes: readonly BusinessProcess[], today: string): string[] {
  const method = home && methodOf(home);
  if (!home) return [];
  const contents: [ApprovedContent, string][] = [...(method ? [['risk-method', methodDigest(method)] as [ApprovedContent, string]] : []), ['protection-need', needDigest(processes)]];
  return contents.flatMap(([content, digest]) => {
    const approval = approvalOf(home, content);
    const state = approvalState(approval, digest, today);
    return approval && state !== 'valid' ? [`${home.uuid}|${content}|${approval.day}|${state}`] : [];
  });
}
