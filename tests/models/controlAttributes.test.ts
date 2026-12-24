/**
 * BSI's attributes of a control: reading them, the filter over them, controls without a value, and the level a selection
 * has in common. Decision IDs: ADR-0001, ADR-0097. Covers TEST-ATTR-01.
 */
import { describe, expect, it } from 'vitest';
import {
  NO_ATTRIBUTE_FILTER,
  attributeFilterFrom,
  attributeOptions,
  attributeValues,
  commonSecurityLevel,
  filterByAttributes,
  withAttributeFilter,
  type AttributeFilter,
} from '@/models/controlAttributes';
import type { Control } from '@/models/control';

// adr_refs: ["ADR-0097"]

const NS = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces/x.csv';
function control(id: string, props: Record<string, string>, verb?: string): [string, Control] {
  return [
    id,
    {
      id,
      title: id,
      props: Object.entries(props).map(([name, value]) => ({ name, value, ns: NS })),
      parts: [{ name: 'statement', prose: id, props: verb ? [{ name: 'modal_verb', value: verb, ns: NS }] : [] }],
    },
  ];
}
const entries = [
  control('a', { sec_level: 'normal-SdT', effort_level: '0' }, 'MUSS'),
  control('b', { sec_level: 'normal-SdT', effort_level: '2', threats: 'G 0.18, G 0.2', confidentiality: '2' }, 'SOLLTE'),
  control('c', { sec_level: 'erhöht', effort_level: '10', threats: 'G 0.2', confidentiality: '0' }, 'KANN'),
];
const filter = (chosen: AttributeFilter['chosen'], includeUnassigned = false): AttributeFilter => ({ chosen, includeUnassigned });
const ids = (f: AttributeFilter) => filterByAttributes(entries, f).shown.map(([id]) => id);

describe('attributeValues', () => {
  it('splits threats and finds the modal verb on the statement', () => {
    expect(attributeValues(entries[1]![1], 'threats')).toEqual(['G 0.18', 'G 0.2']);
    expect(attributeValues(entries[1]![1], 'modalVerb')).toEqual(['SOLLTE']);
    expect(attributeValues(entries[0]![1], 'threats')).toEqual([]);
  });

  it("reads props without a namespace, but not somebody else's", () => {
    const prop = (ns?: string): Control => ({ id: 'x', title: 'x', props: [{ name: 'availability', value: '1', ns }] });
    expect(attributeValues(prop(), 'availability')).toEqual(['1']);
    expect(attributeValues(prop('https://example.com/ns'), 'availability')).toEqual([]);
  });
});

describe('attributeOptions', () => {
  it('counts the values in the order of BSI and leaves out what the source does not have', () => {
    const options = attributeOptions(entries);
    expect(options.get('securityLevel')).toEqual([{ value: 'normal-SdT', count: 2 }, { value: 'erhöht', count: 1 }]);
    expect(options.get('modalVerb')?.map((o) => o.value)).toEqual(['MUSS', 'SOLLTE', 'KANN']);
    expect(options.get('threats')?.map((o) => o.value)).toEqual(['G 0.2', 'G 0.18']);
    expect(options.has('integrity')).toBe(false);
  });

  it('does not offer "no effect" on a protection goal', () => {
    expect(attributeOptions(entries).get('confidentiality')).toEqual([{ value: '2', count: 1 }]);
    expect(attributeOptions([entries[2]!]).has('confidentiality')).toBe(false);
  });
});

describe('filterByAttributes', () => {
  it('shows everything without a choice, also after the last value was taken away', () => {
    expect(ids(NO_ATTRIBUTE_FILTER)).toEqual(['a', 'b', 'c']);
    expect(ids(filter({ threats: [] }))).toEqual(['a', 'b', 'c']);
  });

  it('combines values with OR and attributes with AND', () => {
    expect(ids(filter({ threats: ['G 0.18', 'G 0.2'] }))).toEqual(['b', 'c']);
    expect(ids(filter({ threats: ['G 0.18', 'G 0.2'], securityLevel: ['erhöht'] }))).toEqual(['c']);
  });

  it('compares whole ids: G 0.1 is not G 0.18', () => expect(ids(filter({ threats: ['G 0.1'] }))).toEqual([]));

  it('counts controls without a value, names the attribute and shows them on request', () => {
    const chosen = { threats: ['G 0.18'], securityLevel: ['normal-SdT'] };
    expect(filterByAttributes(entries, filter(chosen))).toMatchObject({ unassigned: 1, missing: ['threats'] });
    expect(ids(filter(chosen))).toEqual(['b']);
    expect(ids(filter(chosen, true))).toEqual(['a', 'b']);
  });

  it('does not count one that another attribute rules out', () => {
    expect(filterByAttributes(entries, filter({ threats: ['G 0.2'], securityLevel: ['erhöht'] }))).toMatchObject({ unassigned: 0, missing: [] });
  });

  it('filters 1,000 controls well within one key press', () => {
    const many = Array.from({ length: 1000 }, (_, i) => control(`m${i}`, { sec_level: 'normal-SdT', threats: 'G 0.18, G 0.19, G 0.20' }, 'MUSS'));
    const start = performance.now();
    attributeOptions(many);
    expect(filterByAttributes(many, filter({ threats: ['G 0.20'], modalVerb: ['MUSS'] })).shown).toHaveLength(1000);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe('commonSecurityLevel', () => {
  const controls = entries.map(([, c]) => c);
  it('is the one filtered level if every control has it', () => {
    expect(commonSecurityLevel(filter({ securityLevel: ['normal-SdT'] }), controls.slice(0, 2))).toBe('normal-SdT');
  });
  it.each([
    ['nothing was filtered', filter({}), controls.slice(0, 2)],
    ['two levels were filtered', filter({ securityLevel: ['normal-SdT', 'erhöht'] }), controls.slice(0, 2)],
    ['another level is in the selection', filter({ securityLevel: ['normal-SdT'] }), controls],
    ['nothing is selected', filter({ securityLevel: ['normal-SdT'] }), []],
  ])('is not said when %s', (_, f, selection) => expect(commonSecurityLevel(f, selection)).toBeUndefined());
});

describe('in the address (ADR-0097 §10)', () => {
  const filter = { chosen: { threats: ['G 0.18', 'G 0.19'], securityLevel: ['erhöht'] }, includeUnassigned: true };

  it('is written and read back, and leaves other parameters alone', () => {
    const params = withAttributeFilter(new URLSearchParams('tab=controls'), filter);
    expect(params.get('tab')).toBe('controls');
    expect(attributeFilterFrom(new URLSearchParams(params.toString()))).toEqual(filter);
  });

  it('is gone from the address once nothing is chosen', () => {
    const params = withAttributeFilter(new URLSearchParams('tab=controls'), filter);
    expect(withAttributeFilter(params, NO_ATTRIBUTE_FILTER).toString()).toBe('tab=controls');
  });

  it('ignores empty and repeated values', () => {
    expect(attributeFilterFrom(new URLSearchParams('threats=&threats=G+0.18&threats=G+0.18&x=1'))).toEqual({
      chosen: { threats: ['G 0.18'] },
      includeUnassigned: false,
    });
  });
});
