/**
 * What BSI says about a control in its vocabulary properties — security level, threats, modal verb, effort, protection
 * goals — and the filter over them (ADR-0097). The only place that knows their names and where they stand. Pure.
 */
import { parseCommaList } from '@/data/commaList';
import { isBsiNamespace } from './bsiFindings';
import type { Control, Part } from './control';
import type { Prop } from './oscalBase';

/** In the order they are offered. */
export const CONTROL_ATTRIBUTES = [
  'securityLevel', 'threats', 'modalVerb', 'effort', 'confidentiality', 'integrity', 'availability', 'authenticity',
] as const;
export type ControlAttribute = (typeof CONTROL_ATTRIBUTES)[number];

export const SECURITY_LEVEL_NORMAL = 'normal-SdT';

interface Definition {
  prop: string;
  /** BSI writes it on the statement instead of the control. */
  onParts?: true;
  /** Known values in their order; others follow. */
  order?: readonly string[];
  /** Not offered as a choice: says that the control has nothing to do with it. */
  noEffect?: string;
}
const GOAL = { order: ['2', '1'], noEffect: '0' } as const;
const DEFINITIONS: Record<ControlAttribute, Definition> = {
  securityLevel: { prop: 'sec_level', order: [SECURITY_LEVEL_NORMAL, 'erhöht'] },
  threats: { prop: 'threats' },
  modalVerb: { prop: 'modal_verb', onParts: true, order: ['MUSS', 'SOLLTE', 'KANN'] },
  effort: { prop: 'effort_level' },
  confidentiality: { prop: 'confidentiality', ...GOAL },
  integrity: { prop: 'integrity', ...GOAL },
  availability: { prop: 'availability', ...GOAL },
  authenticity: { prop: 'authenticity', ...GOAL },
};

const partProps = (parts: readonly Part[] | undefined): Prop[] =>
  (parts ?? []).flatMap((part) => [...(part.props ?? []), ...partProps(part.parts)]);

/** The control's values of an attribute; empty when BSI gave it none. */
export function attributeValues(control: Control, attribute: ControlAttribute): string[] {
  const { prop, onParts } = DEFINITIONS[attribute];
  const props = onParts ? partProps(control.parts) : (control.props ?? []);
  // Without a namespace it is BSI's as well: older catalogs. In somebody else's namespace it is not.
  const own = props.filter((p) => p.name === prop && (p.ns === undefined || isBsiNamespace(p.ns)));
  return [...new Set(own.flatMap((p) => parseCommaList(p.value)))];
}

export interface AttributeOption {
  value: string;
  /** Controls that have it. */
  count: number;
}

/** What can be chosen for these controls; an attribute none of them has is missing. */
export function attributeOptions(entries: readonly [string, Control][]): Map<ControlAttribute, AttributeOption[]> {
  const options = new Map<ControlAttribute, AttributeOption[]>();
  for (const attribute of CONTROL_ATTRIBUTES) {
    const { order = [], noEffect } = DEFINITIONS[attribute];
    const counts = new Map<string, number>();
    for (const [, control] of entries) {
      for (const value of attributeValues(control, attribute)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    if (noEffect) counts.delete(noEffect);
    if (counts.size === 0) continue;
    const rank = (value: string) => (order.includes(value) ? order.indexOf(value) : order.length);
    options.set(
      attribute,
      [...counts]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => rank(a.value) - rank(b.value) || a.value.localeCompare(b.value, 'de', { numeric: true })),
    );
  }
  return options;
}

export interface AttributeFilter {
  chosen: Partial<Record<ControlAttribute, readonly string[]>>;
  /** Also show controls that have no value for a chosen attribute. */
  includeUnassigned: boolean;
}
export const NO_ATTRIBUTE_FILTER: AttributeFilter = { chosen: {}, includeUnassigned: false };

/** The attributes a filter uses. */
export const activeAttributes = ({ chosen }: AttributeFilter): ControlAttribute[] =>
  CONTROL_ATTRIBUTES.filter((attribute) => (chosen[attribute]?.length ?? 0) > 0);

const UNASSIGNED_PARAM = 'unassigned';

/** The filter an address asks for: one parameter per value, e.g. `threats=G+0.18` (ADR-0097 §10). */
export function attributeFilterFrom(params: URLSearchParams): AttributeFilter {
  const chosen: AttributeFilter['chosen'] = {};
  for (const attribute of CONTROL_ATTRIBUTES) {
    const values = [...new Set(params.getAll(attribute))].filter(Boolean);
    if (values.length > 0) chosen[attribute] = values;
  }
  return { chosen, includeUnassigned: params.get(UNASSIGNED_PARAM) === '1' };
}

/** `params` with this filter instead of the one they had. */
export function withAttributeFilter(params: URLSearchParams, filter: AttributeFilter): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const attribute of CONTROL_ATTRIBUTES) {
    next.delete(attribute);
    for (const value of filter.chosen[attribute] ?? []) next.append(attribute, value);
  }
  if (filter.includeUnassigned) next.set(UNASSIGNED_PARAM, '1');
  else next.delete(UNASSIGNED_PARAM);
  return next;
}

export interface AttributeFilterResult {
  shown: [string, Control][];
  /** Controls that only lack a value: hidden, unless the filter includes them. */
  unassigned: number;
  /** The attributes they lack. */
  missing: ControlAttribute[];
}

/** Values of one attribute are combined with OR, attributes with AND. O(controls × chosen attributes). */
export function filterByAttributes(entries: readonly [string, Control][], filter: AttributeFilter): AttributeFilterResult {
  const active = activeAttributes(filter);
  const missing = new Set<ControlAttribute>();
  let unassigned = 0;
  const shown = entries.filter(([, control]) => {
    const lacking: ControlAttribute[] = [];
    for (const attribute of active) {
      const values = attributeValues(control, attribute);
      if (values.length === 0) lacking.push(attribute);
      else if (!values.some((value) => filter.chosen[attribute]!.includes(value))) return false;
    }
    if (lacking.length === 0) return true;
    unassigned += 1;
    for (const attribute of lacking) missing.add(attribute);
    return filter.includeUnassigned;
  });
  return { shown, unassigned, missing: active.filter((attribute) => missing.has(attribute)) };
}

/** The level a selection stands for: the only one that was filtered, if every control has it. */
export function commonSecurityLevel(filter: AttributeFilter, controls: readonly Control[]): string | undefined {
  const levels = filter.chosen.securityLevel ?? [];
  if (levels.length !== 1 || controls.length === 0) return undefined;
  const [level] = levels;
  return controls.every((control) => attributeValues(control, 'securityLevel').join() === level) ? level : undefined;
}
