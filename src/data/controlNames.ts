/**
 * Readable names for the control ids in compliance messages (ADR-0016, amended 2026-12-19): a
 * document names a requirement's control by id only; its label is in a catalog. The catalogs are read
 * only when an issue needs one.
 * Decision IDs: ADR-0016, ADR-0040, ADR-0055.
 */
import { namesControl, type ComplianceIssue } from '@/models/compliance';
import { getReadableId } from '@/models/readableId';
import { logger } from '@/shared/logger';
import { loadCatalogIndex, normalizeControlIdKey, resolveControl, type CatalogIndex } from './catalogResolution';

export type ControlNamer = (controlId: string) => string;
export const controlIdAsName: ControlNamer = (id) => id;

function needsControlNames(issues: readonly ComplianceIssue[]): boolean {
  return issues.some((i) => i.path.some((_, k) => namesControl(i.path, k)));
}

/** Never rejects: if the catalogs cannot be read, messages show the ids. */
export async function loadControlNames(issues: readonly ComplianceIssue[]): Promise<ControlNamer> {
  if (!needsControlNames(issues)) return controlIdAsName;
  let index: CatalogIndex;
  try {
    index = await loadCatalogIndex();
  } catch (e) {
    logger.warn('Control names unavailable; showing ids', ['ADR-0016'], { error: e instanceof Error ? e.message : String(e) });
    return controlIdAsName;
  }
  return (id) => {
    const key = normalizeControlIdKey(id);
    const control =
      resolveControl(index, id)?.control ?? index.catalogs.map((c) => c.removedControlsById?.get(key)).find((c) => c !== undefined);
    return control ? getReadableId(control) : id;
  };
}
