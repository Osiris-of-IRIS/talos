/** The controls of a group as stars: every control at every depth, false for a withdrawn one. O(controls). Decision IDs: ADR-0080. */
import type { CatalogGroup } from './catalog';
import type { Control } from './control';
import { isWithdrawn } from './controlDiff';

const ofControls = (controls: Control[] | undefined): boolean[] => (controls ?? []).flatMap((c) => [!isWithdrawn(c), ...ofControls(c.controls)]);

export function groupStars(group: CatalogGroup): boolean[] {
  return [...ofControls(group.controls), ...(group.groups ?? []).flatMap(groupStars)];
}
