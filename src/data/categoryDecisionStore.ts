// Saves decisions about categories in an SSP (ADR-0108 §1), on what is stored now and not on what a page read. Decision IDs: ADR-0108, ADR-0072.
import { withCategoryDecision, withoutCategoryDecision, type CategoryDecision } from '@/models/categoryDecisions';
import { omit } from '@/models/omit';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { ArtifactRepository } from './artifactRepository';

export async function changeCategoryDecisions(sspUuid: string, { add = [], remove = [] }: { add?: readonly CategoryDecision[]; remove?: readonly string[] }): Promise<SystemSecurityPlan> {
  const start = performance.now();
  const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const record = await repo.get(sspUuid);
  if (!record) throw new Error(`SSP ${sspUuid} is not in the workspace.`);
  const { artifact } = record;
  let props = artifact.systemCharacteristics.props;
  for (const uuid of remove) props = withoutCategoryDecision(props, uuid);
  for (const decision of add) props = withCategoryDecision(props, decision);
  const saved = await repo.update(sspUuid, { ...artifact, systemCharacteristics: { ...omit(artifact.systemCharacteristics, 'props'), ...(props?.length ? { props } : {}) } });
  logger.info('Decisions about categories saved', ['ADR-0108'], { added: add.length, removed: remove.length, durationMs: Math.round(performance.now() - start) });
  return saved.artifact;
}
