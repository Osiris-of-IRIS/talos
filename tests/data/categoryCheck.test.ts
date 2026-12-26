/**
 * Why a category without assets does not apply (ADR-0108 §1–§4): how the decision stands in the SSP of the ISMS, and what is still open.
 * Decision IDs: ADR-0001, ADR-0108, ADR-0044. Covers TEST-CATDEC-01.
 */
import { describe, expect, it } from 'vitest';
import { checkCategories, controlsOfDecisions } from '@/data/categoryCheck';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { categoryDecisions, withCategoryDecision, withoutCategoryDecision, type CategoryDecision } from '@/models/categoryDecisions';
import type { Control } from '@/models/control';
import type { Prop } from '@/models/oscalBase';
import { TALOS_NS } from '@/models/talosProps';
import { DATA_CATEGORY, INFORMATION_CATEGORY } from '@/models/targetObjectCategory';

const OUT = '5f59b23c-8d18-4d5f-ad96-c02ffad10001';
const CLOUD = '04d5e0fa-7b1a-48d5-b87c-1ee0060a0002';
const DNS = 'f88fd07b-f918-45b5-80a5-59fcea430003';
const decision = (uuid: string, title: string, reason = 'We have none.'): CategoryDecision => ({ uuid, title, reason, day: '2026-12-26' });
const control = (id: string, categories: string): Control => ({ id, title: id, props: [{ name: 'target_object_categories', value: categories }] });

const both = control('C2', 'Outsourcing, Cloud-Dienste');
const uncovered: UncoveredCategory[] = [
  { uuid: OUT, title: 'Outsourcing', ancestors: [], controls: [control('C1', 'Outsourcing'), both] },
  { uuid: CLOUD, title: 'Cloud-Dienste', ancestors: [OUT], controls: [both] },
  { uuid: DATA_CATEGORY, title: 'Daten', ancestors: [INFORMATION_CATEGORY], controls: [control('D1', 'Daten')] },
];

describe('the decision in the document', () => {
  const foreign: Prop[] = [{ name: 'category-not-applicable', value: 'Outsourcing', remarks: 'someone else' }, { name: 'x', value: 'y' }];

  it('is a TALOS property with title and reason, and one with the day, tied by the id of the category', () => {
    const props = withCategoryDecision(foreign, decision(OUT, 'Outsourcing'));
    expect(props.slice(0, 2)).toEqual(foreign);
    expect(props.slice(2)).toEqual([
      { name: 'category-not-applicable', ns: TALOS_NS, value: 'Outsourcing', group: `_${OUT}`, remarks: 'We have none.' },
      { name: 'category-decided-on', ns: TALOS_NS, value: '2026-12-26', group: `_${OUT}` },
    ]);
    expect(categoryDecisions(props)).toEqual([decision(OUT, 'Outsourcing')]);
  });

  it('a new decision about a category replaces the old one, and only that one', () => {
    const props = [decision(OUT, 'Outsourcing'), decision(CLOUD, 'Cloud-Dienste'), decision(OUT, 'Outsourcing', '  Changed.  ')].reduce<Prop[]>(withCategoryDecision, []);
    expect(categoryDecisions(props)).toEqual([decision(CLOUD, 'Cloud-Dienste'), decision(OUT, 'Outsourcing', 'Changed.')]);
    expect(categoryDecisions(withoutCategoryDecision(props, OUT))).toEqual([decision(CLOUD, 'Cloud-Dienste')]);
    expect(withoutCategoryDecision(withCategoryDecision(foreign, decision(OUT, 'Outsourcing')), OUT)).toEqual(foreign);
  });

  it('does not count without a reason or without the category', () => {
    const [main, day] = withCategoryDecision([], decision(OUT, 'Outsourcing')) as [Prop, Prop];
    expect(categoryDecisions([{ ...main, remarks: ' ' }, day])).toEqual([]);
    expect(categoryDecisions([{ ...main, group: undefined }, day])).toEqual([]);
    expect(categoryDecisions([main])).toEqual([decision(OUT, 'Outsourcing')].map((d) => ({ ...d, day: '' })));
    expect(categoryDecisions(undefined)).toEqual([]);
  });
});

describe('what is open', () => {
  const titles = (list: readonly { title: string }[]) => list.map((c) => c.title);

  it('without a decision everything but information', () => {
    const check = checkCategories(uncovered, [], []);
    expect(titles(check.open)).toEqual(['Outsourcing', 'Cloud-Dienste']);
    expect(titles(check.information)).toEqual(['Daten']);
    expect(check.decided).toEqual([]);
  });

  it('a control for several categories stays open until all of them are decided', () => {
    const one = checkCategories(uncovered, [], [decision(OUT, 'Outsourcing')]);
    expect(titles(one.open)).toEqual(['Cloud-Dienste']);
    expect(one.open[0]!.controls.map((c) => c.id)).toEqual(['C2']);
    expect(one.decided[0]!.controls.map((c) => c.id)).toEqual(['C1']);
    const all = checkCategories(uncovered, [], [decision(OUT, 'Outsourcing'), decision(CLOUD, 'Cloud-Dienste')]);
    expect(all.open).toEqual([]);
    expect(all.decided.map((d) => d.controls.map((c) => c.id))).toEqual([['C1', 'C2'], ['C2']]);
  });

  it('finds the decision by the id of the category, also under a new name', () => {
    expect(titles(checkCategories(uncovered, [], [decision(OUT, 'Auslagerung')]).open)).toEqual(['Cloud-Dienste']);
  });

  it('a decision does not count once the category has an asset; about one this catalog does not use, nothing is said', () => {
    const check = checkCategories(uncovered, [DNS], [decision(DNS, 'DNS-Server'), decision('5f59b23c-8d18-4d5f-ad96-c02ffad10009', 'Else')]);
    expect(titles(check.outdated)).toEqual(['DNS-Server']);
    expect(check.decided).toEqual([]);
  });

  it('the reason does not stand for a control that is also for information without an information type', () => {
    const shared = control('C9', 'Outsourcing, Daten');
    const check = checkCategories(uncovered.map((c) => (c.uuid === CLOUD ? c : { ...c, controls: [...c.controls, shared] })), [], [decision(OUT, 'Outsourcing'), decision(CLOUD, 'Cloud-Dienste')]);
    expect(check.decided[0]!.controls.map((c) => c.id)).toEqual(['C1', 'C2']);
  });

  it('information can not be left out, not even with a decision', () => {
    const check = checkCategories(uncovered, [], [decision(DATA_CATEGORY, 'Daten')]);
    expect(titles(check.information)).toEqual(['Daten']);
    expect(check.decided).toEqual([]);
  });
});

it('the reason stands for the controls all of whose categories were decided', () => {
  const controls = [control('C1', 'Outsourcing'), both, control('C3', 'IT-Systeme, Outsourcing'), control('C4', '')];
  const ids = (decisions: CategoryDecision[]) => [...controlsOfDecisions(controls, decisions)].map(([uuid, list]) => [uuid, list.map((c) => c.id)]);
  expect(ids([decision(OUT, 'Outsourcing')])).toEqual([[OUT, ['C1']]]);
  expect(ids([decision(OUT, 'Outsourcing'), decision(CLOUD, 'Cloud-Dienste')])).toEqual([[OUT, ['C1', 'C2']], [CLOUD, ['C2']]]);
});
