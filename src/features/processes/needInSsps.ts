// Brings the protection need of assets and information types into the stored SSPs, when the user asks for it (ADR-0110 §7). Decision IDs: ADR-0110, ADR-0072.
import { ArtifactRepository } from '@/data/artifactRepository';
import { getNeedFacts } from '@/data/needFacts';
import { withNeedInSsp } from '@/models/needInSsp';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';

const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

async function changedSsps(): Promise<{ uuid: string; title: string; next: SystemSecurityPlan }[]> {
  const [ssps, facts] = await Promise.all([repo().getAll(), getNeedFacts()]);
  return ssps.flatMap(({ uuid, artifact }) => {
    const next = withNeedInSsp(artifact, facts);
    return next === artifact ? [] : [{ uuid, title: artifact.metadata.title, next }];
  });
}

/** SSPs that say something else than their assets and information types. */
export const sspsWithOtherNeed = async (): Promise<{ uuid: string; title: string }[]> => (await changedSsps()).map(({ uuid, title }) => ({ uuid, title }));

/** Returns how many SSPs got a new version. */
export async function updateNeedInSsps(): Promise<number> {
  const start = performance.now();
  const changed = await changedSsps();
  await Promise.all(changed.map(({ uuid, next }) => repo().update(uuid, next, undefined, 'Protection need: taken over from assets and information types')));
  logger.info('Protection need written into SSPs', ['ADR-0110'], { ssps: changed.length, durationMs: Math.round(performance.now() - start) });
  return changed.length;
}
