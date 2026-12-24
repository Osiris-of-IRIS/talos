/**
 * Controls that others require: BSI's links `rel=required` (ADR-0097 §11, §13). The only place that reads them for a selection and for
 * the order of a POA&M (ADR-0059). Pure.
 */
import { isWithdrawn } from '@/models/controlDiff';
import type { Control } from '@/models/control';
import { controlIdKeys, normalizeControlIdKey } from './catalogResolution';

/** The controls a control links to with this `rel`, as written, each once. */
export function linkedControlIds(control: Control, rel: 'required' | 'related'): string[] {
  const links = (control.links ?? []).filter((l) => l.rel === rel && l.href.startsWith('#'));
  return [...new Set(links.map((l) => l.href.slice(1)))];
}
export const requiredIds = (control: Control): string[] => linkedControlIds(control, 'required');

export interface MissingPrerequisites {
  /** In the source, so they can be selected. Adding all of them leaves none missing. */
  addable: { control: Control; requiredBy: Control[] }[];
  /** Not in the source; `control` if some other document knows them. */
  unavailable: { id: string; control?: Control; requiredBy: Control[] }[];
}

/** Controls of a source by any id they go by. A profile that selects by id has them under their ids only (ADR-0021). */
function finder(source: ReadonlyMap<string, Control>) {
  const byKey = new Map([...source.values()].flatMap((control) => controlIdKeys(control).map((key): [string, Control] => [key, control])));
  const find = (key: string) => source.get(key) ?? byKey.get(key);
  const inSource = (ids: Iterable<string>) => new Set([...ids].flatMap((id) => find(normalizeControlIdKey(id)) ?? []));
  return { find, inSource };
}

/**
 * What the selected controls require, directly or through another one, and the selection lacks. `covered`: ids that are taken care
 * of elsewhere; nothing is asked for them. Withdrawn controls are no requirement (ADR-0055). O(source + links of the controls reached).
 */
export function missingPrerequisites(
  selectedIds: ReadonlySet<string>,
  source: ReadonlyMap<string, Control>,
  covered: ReadonlySet<string> = new Set(),
  lookUp: (key: string) => Control | undefined = () => undefined,
): MissingPrerequisites {
  const { find, inSource } = finder(source);
  const reached = inSource(selectedIds);
  const selected = new Set(reached);
  const coveredKeys = new Set([...covered].map(normalizeControlIdKey));
  const coveredControls = inSource(covered);
  const addable = new Map<Control, Control[]>();
  const unavailable = new Map<string, Control[]>();
  const note = <K>(found: Map<K, Control[]>, key: K, by: Control) => found.set(key, [...(found.get(key) ?? []), by]);

  // A set can grow while it is walked: what is added is visited as well, each control once.
  for (const control of reached) {
    for (const id of requiredIds(control)) {
      const key = normalizeControlIdKey(id);
      const required = find(key);
      if (!required) {
        if (!coveredKeys.has(key)) note(unavailable, key, control);
      } else if (!coveredControls.has(required) && !selected.has(required) && !isWithdrawn(required)) {
        note(addable, required, control);
        reached.add(required);
      }
    }
  }
  return {
    addable: [...addable].map(([control, requiredBy]) => ({ control, requiredBy })),
    unavailable: [...unavailable]
      .map(([id, requiredBy]) => ({ id, control: lookUp(id), requiredBy }))
      .filter(({ control }) => !control || !(isWithdrawn(control) || coveredKeys.has(control.id))),
  };
}

/**
 * The excluded controls that one that stays requires, directly or through another excluded one (ADR-0097 §13). Not excluding any of
 * them leaves none. `elsewhere`: ids another import brings. A control that is neither included nor excluded is not followed: that the
 * selection lacks it is said there.
 */
export function excludedPrerequisites(
  included: ReadonlySet<string> | 'all',
  excluded: ReadonlySet<string>,
  source: ReadonlyMap<string, Control>,
  elsewhere: ReadonlySet<string> = new Set(),
): MissingPrerequisites['addable'] {
  const { inSource } = finder(source);
  const all = new Set(source.values());
  const leftOut = inSource(excluded);
  const staying = [...(included === 'all' ? all : inSource(included))].filter((c) => !leftOut.has(c) && !isWithdrawn(c));
  const others = [...all].filter((c) => !leftOut.has(c));
  const ids = (controls: readonly Control[]) => controls.map((c) => c.id);
  return missingPrerequisites(new Set(ids(staying)), source, new Set([...elsewhere, ...ids(others)])).addable;
}
