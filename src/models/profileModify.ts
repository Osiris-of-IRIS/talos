/**
 * Applies a profile's `modify` (alters, then set-parameters) to a resolved control set
 * (ADR-0050). Pure: input controls are shared catalog objects and are never mutated; a control that
 * is tailored is cloned once and every key that pointed at it (literal id and `_uuid` alt key,
 * ADR-0021) points at the one clone. Unmatched entries come back as diagnostics, not errors (§4).
 *
 * Cost: O(#controls) to remap keys + one `structuredClone` per tailored control + a param-id index
 * built once — linear in the size of the selection. Decision IDs: ADR-0050, ADR-0021, ADR-0032.
 */
import type { Control, Parameter, Part } from './control';
import type { Prop } from './oscalBase';
import type { AlterAdd, AlterRemove, Modify, ProfileSetParameter } from './profile';

export type ModifyDiagnostic =
  | { code: 'alter-control-unmatched'; controlId: string }
  | { code: 'alter-remove-unmatched'; controlId: string; remove: AlterRemove }
  | { code: 'alter-add-target-unmatched'; controlId: string; byId: string }
  | { code: 'set-parameter-unmatched'; paramId: string };

export type RemovedItemName = 'param' | 'prop' | 'link' | 'part';

export interface ControlTailoring {
  /** Part objects of the tailored control that an add inserted (for the "added" marker). */
  addedParts: Part[];
  /** What the removes took out, as display labels. */
  removed: { itemName: RemovedItemName; label: string }[];
}

export interface ModifyResult {
  controlsById: Map<string, Control>;
  diagnostics: ModifyDiagnostic[];
  /** Keyed by the tailored control object found in `controlsById`. */
  tailoring: Map<Control, ControlTailoring>;
}

function hasModify(modify: Modify | undefined): modify is Modify {
  return !!modify && ((modify.alters?.length ?? 0) > 0 || (modify.setParameters?.length ?? 0) > 0);
}

// ---------------------------------------------------------------- removes

interface ItemView {
  itemName: RemovedItemName;
  id?: string;
  name?: string;
  class?: string;
  ns?: string;
}

function matches(item: ItemView, r: AlterRemove): boolean {
  const criteria: [string | undefined, string | undefined][] = [
    [r.byId, item.id],
    [r.byName, item.name],
    [r.byClass, item.class],
    [r.byNs, item.ns],
    [r.byItemName, item.itemName],
  ];
  const given = criteria.filter(([want]) => want !== undefined);
  return given.length > 0 && given.every(([want, have]) => have !== undefined && want === have);
}

function label(item: ItemView): string {
  const main = item.name ?? item.id ?? item.itemName;
  return item.id && item.name ? `${item.name} (${item.id})` : main;
}

/** Returns `list` without the items that match `r` (undefined when none are left), recording what was removed. */
function filterList<T>(
  list: T[] | undefined,
  view: (x: T) => ItemView,
  r: AlterRemove,
  removed: ControlTailoring['removed'],
): T[] | undefined {
  if (!list) return list;
  const kept = list.filter((x) => {
    const v = view(x);
    if (matches(v, r)) {
      removed.push({ itemName: v.itemName, label: label(v) });
      return false;
    }
    return true;
  });
  return kept.length ? kept : undefined;
}

const propView = (p: Prop): ItemView => ({
  itemName: 'prop',
  name: p.name,
  class: p.class,
  ns: p.ns,
});
const linkView = (): ItemView => ({ itemName: 'link' });
const paramView = (p: Parameter): ItemView => ({ itemName: 'param', id: p.id, class: p.class });
const partView = (p: Part): ItemView => ({
  itemName: 'part',
  id: p.id,
  name: p.name,
  class: p.class,
  ns: p.ns,
});

function removeFromParts(
  parts: Part[] | undefined,
  r: AlterRemove,
  removed: ControlTailoring['removed'],
): Part[] | undefined {
  const kept = filterList(parts, partView, r, removed);
  for (const p of kept ?? []) {
    setOrDelete(p, 'props', filterList(p.props, propView, r, removed));
    setOrDelete(p, 'links', filterList(p.links, linkView, r, removed));
    setOrDelete(p, 'parts', removeFromParts(p.parts, r, removed));
  }
  return kept;
}

function setOrDelete<T extends object, K extends keyof T>(obj: T, key: K, value: T[K] | undefined) {
  if (value === undefined) delete obj[key];
  else obj[key] = value;
}

function applyRemove(c: Control, r: AlterRemove, t: ControlTailoring): boolean {
  const before = t.removed.length;
  setOrDelete(c, 'params', filterList(c.params, paramView, r, t.removed));
  setOrDelete(c, 'props', filterList(c.props, propView, r, t.removed));
  setOrDelete(c, 'links', filterList(c.links, linkView, r, t.removed));
  setOrDelete(c, 'parts', removeFromParts(c.parts, r, t.removed));
  return t.removed.length > before;
}

// ---------------------------------------------------------------- adds

interface Found<T> {
  list: T[];
  index: number;
}

function findPart(
  parts: Part[] | undefined,
  id: string,
): (Found<Part> & { part: Part }) | undefined {
  for (let i = 0; i < (parts ?? []).length; i++) {
    const p = parts![i]!;
    if (p.id === id) return { list: parts!, index: i, part: p };
    const nested = findPart(p.parts, id);
    if (nested) return nested;
  }
  return undefined;
}

function insert<T>(
  list: T[] | undefined,
  items: T[] | undefined,
  atStart: boolean,
): T[] | undefined {
  if (!items?.length) return list;
  const copy = structuredClone(items);
  return atStart ? [...copy, ...(list ?? [])] : [...(list ?? []), ...copy];
}

/** Applies one add; returns false when its by-id target is not in the control. */
function applyAdd(c: Control, add: AlterAdd, t: ControlTailoring): boolean {
  const position = add.position ?? 'ending';
  const newParts = add.parts ? structuredClone(add.parts) : undefined;
  if (newParts) t.addedParts.push(...newParts);

  if (!add.byId) {
    const atStart = position === 'starting' || position === 'before';
    if (add.title) c.title = add.title;
    setOrDelete(c, 'params', insert(c.params, add.params, atStart));
    setOrDelete(c, 'props', insert(c.props, add.props, atStart));
    setOrDelete(c, 'links', insert(c.links, add.links, atStart));
    if (newParts)
      c.parts = atStart ? [...newParts, ...(c.parts ?? [])] : [...(c.parts ?? []), ...newParts];
    return true;
  }

  const paramIdx = (c.params ?? []).findIndex((p) => p.id === add.byId);
  if (paramIdx >= 0 && (position === 'before' || position === 'after')) {
    const at = position === 'before' ? paramIdx : paramIdx + 1;
    c.params!.splice(at, 0, ...structuredClone(add.params ?? []));
    return true;
  }

  const found = findPart(c.parts, add.byId);
  if (!found) {
    if (newParts) t.addedParts.splice(t.addedParts.length - newParts.length, newParts.length);
    return false;
  }
  if (position === 'before' || position === 'after') {
    const at = position === 'before' ? found.index : found.index + 1;
    found.list.splice(at, 0, ...(newParts ?? []));
  } else {
    const atStart = position === 'starting';
    const p = found.part;
    if (add.title) p.title = add.title;
    setOrDelete(p, 'props', insert(p.props, add.props, atStart));
    setOrDelete(p, 'links', insert(p.links, add.links, atStart));
    if (newParts)
      p.parts = atStart ? [...newParts, ...(p.parts ?? [])] : [...(p.parts ?? []), ...newParts];
  }
  return true;
}

// ---------------------------------------------------------------- set-parameters

function mergeSetParameter(param: Parameter, sp: ProfileSetParameter) {
  // OSCAL: a param has `values` or `select`, never both — the one the set-parameter gives wins.
  if (sp.values?.length) {
    param.values = [...sp.values];
    delete param.select;
  } else if (sp.select !== undefined) {
    param.select = structuredClone(sp.select);
    delete param.values;
  }
  if (sp.label !== undefined) param.label = sp.label;
  if (sp.usage !== undefined) param.usage = sp.usage;
  if (sp.class !== undefined) param.class = sp.class;
  if (sp.remarks !== undefined) param.remarks = sp.remarks;
  if (sp.props?.length) param.props = [...(param.props ?? []), ...structuredClone(sp.props)];
  if (sp.links?.length) param.links = [...(param.links ?? []), ...structuredClone(sp.links)];
  // ADR-0051 §3: constraints and guidelines are appended like props and links.
  if (sp.constraints?.length) param.constraints = [...(param.constraints ?? []), ...structuredClone(sp.constraints)];
  if (sp.guidelines?.length) param.guidelines = [...(param.guidelines ?? []), ...structuredClone(sp.guidelines)];
}

// ---------------------------------------------------------------- entry point

export function applyProfileModify(
  controlsById: Map<string, Control>,
  modify: Modify | undefined,
): ModifyResult {
  const diagnostics: ModifyDiagnostic[] = [];
  const tailoring = new Map<Control, ControlTailoring>();
  if (!hasModify(modify)) return { controlsById, diagnostics, tailoring };

  const clones = new Map<Control, Control>();
  const tailor = (original: Control): Control => {
    let clone = clones.get(original);
    if (!clone) {
      clone = structuredClone(original);
      clones.set(original, clone);
      tailoring.set(clone, { addedParts: [], removed: [] });
    }
    return clone;
  };
  const lookup = (id: string) => controlsById.get(id) ?? controlsById.get(id.toLowerCase());

  for (const alter of modify.alters ?? []) {
    const original = lookup(alter.controlId);
    if (!original) {
      diagnostics.push({ code: 'alter-control-unmatched', controlId: alter.controlId });
      continue;
    }
    const c = tailor(original);
    const t = tailoring.get(c)!;
    for (const r of alter.removes ?? []) {
      if (!applyRemove(c, r, t))
        diagnostics.push({ code: 'alter-remove-unmatched', controlId: alter.controlId, remove: r });
    }
    for (const add of alter.adds ?? []) {
      if (!applyAdd(c, add, t))
        diagnostics.push({
          code: 'alter-add-target-unmatched',
          controlId: alter.controlId,
          byId: add.byId!,
        });
    }
  }

  if (modify.setParameters?.length) {
    // Index params of the (possibly altered) controls once: original or its clone.
    const ownerByParam = new Map<string, Control>();
    for (const original of new Set(controlsById.values())) {
      const current = clones.get(original) ?? original;
      for (const p of current.params ?? [])
        if (!ownerByParam.has(p.id)) ownerByParam.set(p.id, original);
    }
    for (const sp of modify.setParameters) {
      const owner = ownerByParam.get(sp.paramId);
      if (!owner) {
        diagnostics.push({ code: 'set-parameter-unmatched', paramId: sp.paramId });
        continue;
      }
      const c = tailor(owner);
      mergeSetParameter(
        c.params!.find((p) => p.id === sp.paramId)!,
        sp,
      );
    }
  }

  if (clones.size === 0) return { controlsById, diagnostics, tailoring };
  const out = new Map<string, Control>();
  for (const [key, control] of controlsById) out.set(key, clones.get(control) ?? control);
  return { controlsById: out, diagnostics, tailoring };
}
