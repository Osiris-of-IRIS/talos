/**
 * Ancestor-chain matching between a catalog control's `target_object_categories` tag(s) and the
 * BSI target-object-category hierarchy (ADR-0026). Controls tag themselves with the category's
 * German title (not its uuid), on either their own `props` or nested inside a `part`'s `props`
 * (verified against the live BSI Kernel catalog — the tag usually lives on the `statement` part).
 *
 * Example from the BSI hierarchy: an asset mapped to "Webanwendungen" also pulls in controls
 * tagged "Webserver" or "Anwendungen" — its ancestors via `ChildOfUUID`.
 *
 * Why titles and not uuids (ADR-0039): assets reach their category by uuid (asset type ->
 * `targetobj_class_uuid`), and the ancestor chain is walked by uuid; only the last hop — category
 * -> catalog controls — is by title, because BSI's catalogs carry nothing but the title (checked
 * for all 636 tags of the GS++ resolved catalog @ c3f3785). Robustness measures here:
 *  - a tag may list several categories, comma-joined ("Nutzende, Mobile Endgeräte": 48 of 636
 *    upstream tags) — split before matching (no category title contains a comma);
 *  - titles are compared trimmed and Unicode-NFC-normalised;
 *  - `unknownCategoryTitles` reports tags the loaded hierarchy does not know (e.g. a workspace
 *    catalog adopted before BSI renamed a category), so callers can warn instead of silently
 *    dropping those controls.
 */
import type { Control, Part } from '@/models/control';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';

const TARGET_OBJECT_CATEGORIES_PROP = 'target_object_categories';

/** Index target-object-categories by uuid for ancestor-chain lookups. */
export function buildCategoryIndex(
  rows: TargetObjectCategory[],
): Map<string, TargetObjectCategory> {
  return new Map(rows.map((r) => [r.uuid, r]));
}

/**
 * The category's own uuid followed by every ancestor's uuid, walking `parentUuid` to the root.
 * Guards against a malformed cycle by stopping once a uuid repeats.
 */
export function ancestorChain(
  categoryUuid: string,
  byUuid: Map<string, TargetObjectCategory>,
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let current: string | undefined = categoryUuid;
  while (current && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = byUuid.get(current)?.parentUuid;
  }
  return chain;
}

/** Canonical form for comparing category titles: trimmed, Unicode NFC. */
export function normalizeCategoryTitle(title: string): string {
  return title.normalize('NFC').trim();
}

/** Split one `target_object_categories` prop value into its (normalised) category titles. */
export function splitCategoryTag(value: string): string[] {
  return value
    .split(',')
    .map(normalizeCategoryTitle)
    .filter((title) => title.length > 0);
}

/** `ancestorChain`, resolved to the German titles controls actually tag themselves with. */
export function categoryTitlesInChain(
  categoryUuid: string,
  byUuid: Map<string, TargetObjectCategory>,
): string[] {
  return ancestorChain(categoryUuid, byUuid)
    .map((uuid) => byUuid.get(uuid)?.title)
    .filter((title): title is string => Boolean(title))
    .map(normalizeCategoryTitle);
}

function partTargetCategories(parts: Part[] | undefined): string[] {
  const out: string[] = [];
  for (const part of parts ?? []) {
    for (const prop of part.props ?? []) {
      if (prop.name === TARGET_OBJECT_CATEGORIES_PROP) out.push(...splitCategoryTag(prop.value));
    }
    out.push(...partTargetCategories(part.parts));
  }
  return out;
}

/**
 * Every `target_object_categories` value tagged anywhere on a control: its own `props`, and
 * recursively through its `parts` (and their nested `parts`). Does not descend into nested
 * sub-controls (`control.controls`) — those are indexed as separate controls elsewhere.
 */
export function controlTargetCategories(control: Control): string[] {
  const ownProps = (control.props ?? [])
    .filter((p) => p.name === TARGET_OBJECT_CATEGORIES_PROP)
    .flatMap((p) => splitCategoryTag(p.value));
  return [...ownProps, ...partTargetCategories(control.parts)];
}

/**
 * Distinct tagged category titles (sorted) that do not occur in the loaded hierarchy. Controls
 * carrying only such tags can never match an asset — typically a catalog older (or newer) than the
 * live namespace CSV after a BSI rename (ADR-0039).
 */
export function unknownCategoryTitles(
  controls: Iterable<Control>,
  rows: TargetObjectCategory[],
): string[] {
  const known = new Set(rows.map((r) => normalizeCategoryTitle(r.title)));
  const unknown = new Set<string>();
  for (const control of controls) {
    for (const title of controlTargetCategories(control)) {
      if (!known.has(title)) unknown.add(title);
    }
  }
  return [...unknown].sort((a, b) => a.localeCompare(b, 'de'));
}

/** True when a control carries no `target_object_categories` tag at all — BSI-style ISMS scope. */
export function hasNoTargetObjectCategory(control: Control): boolean {
  return controlTargetCategories(control).length === 0;
}

/**
 * True when a control's tagged categories intersect a pre-resolved set of eligible titles (an
 * ancestor chain resolved once, e.g. via `categoryTitlesInChain`). Splitting this out from
 * `controlMatchesCategoryOrAncestor` lets a caller filtering many controls against the *same*
 * asset's category resolve the chain once instead of once per control.
 */
export function controlMatchesAnyTitle(control: Control, eligibleTitles: Set<string>): boolean {
  return controlTargetCategories(control).some((title) => eligibleTitles.has(title));
}

/**
 * True when a control's tagged category is the given category itself, or one of its ancestors
 * (per the BSI hierarchy) — the BSI-style per-asset SSP matching rule.
 */
export function controlMatchesCategoryOrAncestor(
  control: Control,
  categoryUuid: string,
  byUuid: Map<string, TargetObjectCategory>,
): boolean {
  return controlMatchesAnyTitle(control, new Set(categoryTitlesInChain(categoryUuid, byUuid)));
}

export interface UncoveredCategory {
  uuid: string;
  title: string;
  /** Ids of the categories above it. */
  ancestors: string[];
  controls: Control[];
}

/**
 * Controls that reach no asset because none of their categories has one, by category (ADR-0102 §3); most controls first. `covered`: the
 * titles of the categories in use with their ancestors. Categories the hierarchy does not know are `unknownCategoryTitles`.
 */
export function uncoveredCategories(controls: Iterable<Control>, covered: ReadonlySet<string>, rows: TargetObjectCategory[]): UncoveredCategory[] {
  const known = new Map(rows.map((r) => [normalizeCategoryTitle(r.title), r.uuid]));
  const byUuid = buildCategoryIndex(rows);
  const found = new Map<string, Control[]>();
  for (const control of controls) {
    const titles = new Set(controlTargetCategories(control));
    if ([...titles].some((title) => covered.has(title))) continue;
    for (const title of titles) if (known.has(title)) found.set(title, [...(found.get(title) ?? []), control]);
  }
  return [...found]
    .map(([title, list]) => ({ uuid: known.get(title)!, title, ancestors: ancestorChain(known.get(title)!, byUuid).slice(1), controls: list }))
    .sort((a, b) => b.controls.length - a.controls.length || a.title.localeCompare(b.title, 'de'));
}
