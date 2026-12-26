/**
 * Why a target-object category does not apply (ADR-0108 §1): kept in `system-characteristics` of the SSP of the ISMS. Each decision is a
 * TALOS property with the title of the category and the reason, and a second one with the day; `group` ties them and holds the id
 * of the category, as `_<uuid>` because a token can not start with a digit. Pure. Decision IDs: ADR-0108, ADR-0044.
 */
import type { Prop } from './oscalBase';
import { isTalosProp, TALOS_NS, TALOS_PROP } from './talosProps';

export interface CategoryDecision {
  /** Of the category in BSI's list: its title can change. */
  uuid: string;
  title: string;
  reason: string;
  /** `YYYY-MM-DD`; empty if the document does not say. */
  day: string;
}

const groupOf = (uuid: string) => `_${uuid}`;
const isDecision = (p: Prop) => isTalosProp(p, TALOS_PROP.categoryNotApplicable) || isTalosProp(p, TALOS_PROP.categoryDecidedOn);

/** One without a reason or a category is none. */
export function categoryDecisions(props: readonly Prop[] | undefined): CategoryDecision[] {
  const own = (props ?? []).filter(isDecision);
  return own.flatMap(({ name, value, group, remarks }) => {
    const reason = remarks?.trim();
    if (name !== TALOS_PROP.categoryNotApplicable || !group?.startsWith('_') || !reason) return [];
    const day = own.find((p) => p.name === TALOS_PROP.categoryDecidedOn && p.group === group)?.value ?? '';
    return [{ uuid: group.slice(1), title: value, reason, day }];
  });
}

export const withoutCategoryDecision = (props: readonly Prop[] | undefined, uuid: string): Prop[] =>
  (props ?? []).filter((p) => !(isDecision(p) && p.group === groupOf(uuid)));

/** Adds the decision; an earlier one about the same category goes. */
export function withCategoryDecision(props: readonly Prop[] | undefined, { uuid, title, reason, day }: CategoryDecision): Prop[] {
  const group = groupOf(uuid);
  return [
    ...withoutCategoryDecision(props, uuid),
    { name: TALOS_PROP.categoryNotApplicable, ns: TALOS_NS, value: title, group, remarks: reason.trim() },
    { name: TALOS_PROP.categoryDecidedOn, ns: TALOS_NS, value: day, group },
  ];
}
