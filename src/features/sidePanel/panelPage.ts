/** Which pages have a panel, and about what (ADR-0113 §1). Pages that use the whole width, forms and the homepage have none. Decision IDs: ADR-0113. */
import { navigationGroups } from '@/app/navigation';
import { documentOfPath } from '@/features/shared/documentPath';
import type { OscalArtifactType } from '@/models/oscalBase';

export type PanelPage = { kind: 'document'; type: OscalArtifactType; uuid: string } | { kind: 'list' };

const FULL_WIDTH = ['/starchart', '/architecture'];
const LISTS = new Set(navigationGroups(true).flatMap((g) => g.features.map((f) => f.path)).filter((path) => !FULL_WIDTH.includes(path)));

export function panelPageOf(pathname: string): PanelPage | null {
  if (LISTS.has(pathname)) return { kind: 'list' };
  const document = documentOfPath(pathname);
  return document && { kind: 'document', ...document };
}
