/**
 * Comparing two versions of a control set (ADR-0055 §1, §2). Pure. Controls are matched by id only —
 * never by label (positional, BSI reassigns them) nor by alt-identifier (no migration between ids).
 * Inputs are `indexCatalogControls` maps or a profile's effective controls; each control is reported
 * once, under its own id. O(controls).
 * Decision IDs: ADR-0055, ADR-0021.
 */
import type { Control, Part } from './control';

export type ControlChangeAspect = 'title' | 'text' | 'parameters';

export interface ControlDiff {
  added: Control[];
  removed: Control[];
  /** Still there, but withdrawn by its publisher in the new version. */
  withdrawn: Control[];
  changed: { control: Control; aspects: ControlChangeAspect[] }[];
}

const OSCAL_NS = 'http://csrc.nist.gov/ns/oscal';

/** OSCAL's own `status` prop with the value `withdrawn` (not a same-named prop of someone else). */
export function isWithdrawn(control: Control): boolean {
  return (control.props ?? []).some(
    (p) => p.name === 'status' && p.value === 'withdrawn' && (p.ns === undefined || p.ns === OSCAL_NS),
  );
}

/** `[id, control]` entries without the withdrawn controls: what a new selection may take (ADR-0055). */
export function activeControlEntries(entries: readonly [string, Control][]): [string, Control][] {
  return entries.filter(([, control]) => !isWithdrawn(control));
}

/** Parts without their ids: a renamed part (`_stm` → `_smt`) is not a change of text. */
function partText(parts: Part[] | undefined): unknown[] {
  return (parts ?? []).map((p) => [p.name, p.title ?? '', p.prose ?? '', partText(p.parts)]);
}

function paramText(control: Control): unknown[] {
  return (control.params ?? []).map((p) => [
    p.id, p.label ?? '', p.usage ?? '', p.values ?? [], p.select?.howMany ?? '', p.select?.choice ?? [],
    (p.constraints ?? []).map((c) => c.description ?? ''), (p.guidelines ?? []).map((g) => g.prose),
  ]);
}

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

function changedAspects(before: Control, after: Control): ControlChangeAspect[] {
  const aspects: ControlChangeAspect[] = [];
  if (before.title !== after.title) aspects.push('title');
  if (differs(partText(before.parts), partText(after.parts))) aspects.push('text');
  if (differs(paramText(before), paramText(after))) aspects.push('parameters');
  return aspects;
}

/** The controls of an index once each (it also holds `_{uuid}` aliases, ADR-0021). */
function byOwnId(index: ReadonlyMap<string, Control>): Map<string, Control> {
  return new Map([...index.values()].map((c) => [c.id, c]));
}

export function diffControls(before: ReadonlyMap<string, Control>, after: ReadonlyMap<string, Control>): ControlDiff {
  const old = byOwnId(before);
  const next = byOwnId(after);
  const diff: ControlDiff = { added: [], removed: [], withdrawn: [], changed: [] };
  for (const control of next.values()) {
    const previous = old.get(control.id);
    if (!previous) {
      diff.added.push(control);
    } else if (isWithdrawn(control) && !isWithdrawn(previous)) {
      diff.withdrawn.push(control);
    } else {
      const aspects = changedAspects(previous, control);
      if (aspects.length > 0) diff.changed.push({ control, aspects });
    }
  }
  for (const control of old.values()) if (!next.has(control.id)) diff.removed.push(control);
  return diff;
}

/** The dropped controls to keep on a record after an update: earlier and new ones, minus those that returned. */
export function mergeRemovedControls(
  earlier: readonly Control[] | undefined,
  removedNow: readonly Control[],
  after: ReadonlyMap<string, Control>,
): Control[] {
  const present = byOwnId(after);
  const merged = new Map<string, Control>();
  for (const control of [...(earlier ?? []), ...removedNow]) {
    if (present.has(control.id)) continue;
    const own = { ...control };
    delete own.controls; // nested controls are listed themselves, if they are gone too
    merged.set(own.id, own);
  }
  return [...merged.values()];
}
