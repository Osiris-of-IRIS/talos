/**
 * The order of work of a POA&M (ADR-0059 §2, PO Q4). A control that another item's control *requires* (BSI `links rel=required`) comes
 * first; otherwise by BSI effort 0 ("not rated, always mandatory"), then 1–5, then no effort; then the given order. "related" links
 * are only shown. Kahn's algorithm, O(n log n + edges). Pure. Decision IDs: ADR-0059.
 */
import type { Control } from '@/models/control';
import { attributeValues } from '@/models/controlAttributes';
import { linkedControlIds, requiredIds } from './prerequisites';

/** What the order needs to know about a control (from the catalog, `controlFacts`). */
export interface ControlFacts {
  /** BSI effort level 0–5, undefined when the control has none. */
  effort?: number;
  /** Control ids this control requires (BSI `links rel=required`). */
  requires: string[];
  /** Control ids it is related to (`rel=related`), shown only. */
  related: string[];
}

export function controlFacts(control: Control): ControlFacts {
  const [effortText] = attributeValues(control, 'effort');
  const effort = effortText !== undefined && /^[0-5]$/.test(effortText) ? Number(effortText) : undefined;
  return { effort, requires: requiredIds(control), related: linkedControlIds(control, 'related') };
}

/** Effort rank: 0 first, then 1–5, no effort last (PO Q4). */
const rank = (effort: number | undefined) => (effort === undefined ? 6 : effort);

export function orderPoamEntries(
  entries: readonly { key: string; effort?: number; requires: string[] }[],
): { order: string[]; cyclic: string[] } {
  const keys = new Set(entries.map((e) => e.key));
  const position = new Map(entries.map((e, i) => [e.key, i]));
  const pending = new Map(
    entries.map((e) => [e.key, new Set(e.requires.filter((r) => keys.has(r) && r !== e.key))]),
  );
  const dependants = new Map<string, string[]>();
  for (const [key, reqs] of pending)
    for (const r of reqs) dependants.set(r, [...(dependants.get(r) ?? []), key]);
  const byPriority = (a: (typeof entries)[number], b: (typeof entries)[number]) =>
    rank(a.effort) - rank(b.effort) || position.get(a.key)! - position.get(b.key)!;
  const entryOf = new Map(entries.map((e) => [e.key, e]));
  const order: string[] = [];
  const ready = entries.filter((e) => pending.get(e.key)!.size === 0);
  while (ready.length > 0) {
    ready.sort(byPriority);
    const next = ready.shift()!;
    order.push(next.key);
    for (const d of dependants.get(next.key) ?? []) {
      const reqs = pending.get(d)!;
      reqs.delete(next.key);
      if (reqs.size === 0) ready.push(entryOf.get(d)!);
    }
  }
  const cyclic = entries.filter((e) => !order.includes(e.key)).map((e) => e.key);
  order.push(
    ...[...cyclic]
      .map((k) => entryOf.get(k)!)
      .sort(byPriority)
      .map((e) => e.key),
  );
  return { order, cyclic: [...cyclic].sort() };
}
