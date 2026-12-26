/**
 * Which categories without an asset still need a decision (ADR-0108 §2–§4). A control for several categories is settled only when all of
 * them are. Information always exists: its categories are never left out, TALOS asks for information types. Pure. Decision IDs: ADR-0108, ADR-0102.
 */
import type { CategoryDecision } from '@/models/categoryDecisions';
import type { Control } from '@/models/control';
import { isInformationCategory } from '@/models/targetObjectCategory';
import { controlTargetCategories, normalizeCategoryTitle, type UncoveredCategory } from './targetObjectHierarchy';

export interface DecidedCategory extends CategoryDecision {
  /** Those the reason stands for. */
  controls: Control[];
}

export interface CategoryCheck {
  open: UncoveredCategory[];
  /** Categories of information, for which the information types are missing. */
  information: UncoveredCategory[];
  decided: DecidedCategory[];
  /** Decisions that no longer count, as the category has an asset now. */
  outdated: CategoryDecision[];
}

/** `covered`: ids of the categories that have an asset. */
export function checkCategories(uncovered: readonly UncoveredCategory[], covered: readonly string[], decisions: readonly CategoryDecision[]): CategoryCheck {
  const byUuid = new Map(decisions.map((d) => [d.uuid, d]));
  const information = uncovered.filter((c) => isInformationCategory(c.uuid));
  const others = uncovered.filter((c) => !isInformationCategory(c.uuid));
  const open = others.filter((c) => !byUuid.has(c.uuid));
  const unsettled = new Set([...open, ...information].flatMap((c) => c.controls));
  return {
    open,
    information,
    decided: others.flatMap((c) => {
      const decision = byUuid.get(c.uuid);
      return decision ? [{ ...decision, title: c.title, controls: c.controls.filter((control) => !unsettled.has(control)) }] : [];
    }),
    outdated: decisions.filter((d) => covered.includes(d.uuid)),
  };
}

/** By category, where only the document is known: the controls all of whose categories were decided. */
export function controlsOfDecisions(controls: Iterable<Control>, decisions: readonly CategoryDecision[]): Map<string, Control[]> {
  const uuidOf = new Map(decisions.map((d) => [normalizeCategoryTitle(d.title), d.uuid]));
  const found = new Map<string, Control[]>(decisions.map((d) => [d.uuid, []]));
  for (const control of controls) {
    const titles = [...new Set(controlTargetCategories(control))];
    if (titles.length > 0 && titles.every((title) => uuidOf.has(title))) for (const title of titles) found.get(uuidOf.get(title)!)!.push(control);
  }
  return found;
}
