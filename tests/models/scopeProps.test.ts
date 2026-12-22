/**
 * BSI scope properties and review status in document metadata (ADR-0069): read in every spelling BSI used,
 * written in today's, nothing else touched. Covers TEST-SCOPE-01.
 */
import { describe, expect, it } from 'vitest';
import { getReviewStatus, getScope, withScope, SCOPE_PROP_NAMES } from '@/models/scopeProps';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';
import { documentDetailsFromOscal } from '../../tools/libraryLayout.mjs';
import type { Prop } from '@/models/oscalBase';

// adr_refs: ["ADR-0069", "ADR-0065"]

const p = (name: string, value: string, ns?: string): Prop => ({ name, value, ...(ns ? { ns } : {}) });

describe('getScope', () => {
  it.each([
    ['today', p('scope_target_audience', ' KMU ', BSI_PROPERTY_NS), 'targetAudience', 'KMU'],
    ['BSI draft with a versioned OSCAL namespace', p('scope_implements_norm', '§ 44', 'http://csrc.nist.gov/ns/oscal/1.0'), 'norm', '§ 44'],
    ['older name', p('scope-audience', 'KRITIS', 'https://bsi.bund.de/custom'), 'targetAudience', 'KRITIS'],
    ['older bare name without namespace', p('product', 'Keycloak'), 'product', 'Keycloak'],
  ] as const)('%s', (_n, prop, field, expected) => expect(getScope([prop], field)).toBe(expected));

  it('a bare name in another namespace belongs to someone else', () => {
    expect(getScope([p('product', 'X', 'https://vendor.example/ns')], 'product')).toBe('');
  });

  it('several values are listed, absent and blank ones are empty', () => {
    expect(getScope([p('scope_implements_norm', 'A'), p('scope_implements_norm', 'B')], 'norm')).toBe('A, B');
    expect(getScope([p('scope_product', '  ')], 'product')).toBe('');
    expect(getScope(undefined, 'norm')).toBe('');
  });
});

describe('withScope', () => {
  const before = [p('language', 'de'), { ...p('product', 'Old', 'https://bsi.bund.de/custom'), remarks: 'r' }, p('product', 'X', 'https://vendor.example/ns')];

  it('writes today’s name and namespace in place, keeps remarks and every other prop', () => {
    expect(withScope(before, 'product', ' New ')).toEqual([
      before[0],
      { name: 'scope_product', value: 'New', ns: BSI_PROPERTY_NS, remarks: 'r' },
      before[2],
    ]);
    expect(before[1]!.value).toBe('Old');
  });

  it('adds a missing one, joins duplicates into one, removes on blank', () => {
    expect(withScope(undefined, 'norm', 'N')).toEqual([p('scope_implements_norm', 'N', BSI_PROPERTY_NS)]);
    expect(withScope([p('scope_implements_norm', 'A'), p('norm', 'B')], 'norm', 'C')).toEqual([p('scope_implements_norm', 'C', BSI_PROPERTY_NS)]);
    expect(withScope(before, 'product', ' ')).toEqual([before[0], before[2]]);
  });
});

it('getReviewStatus reads BSI’s namespaces only', () => {
  expect(getReviewStatus([p('review-status', 'draft', 'https://bsi.bund.de/ns/review')])).toBe('draft');
  expect(getReviewStatus([p('review-status', 'approved', BSI_PROPERTY_NS)])).toBe('approved');
  expect(getReviewStatus([p('review-status', 'draft', 'https://vendor.example/ns')])).toBeUndefined();
  expect(getReviewStatus(undefined)).toBeUndefined();
});

it('the library index generator knows the same names', () => {
  const names = (key: 'targetGroups' | 'norms', list: readonly string[]) =>
    list.forEach((name) => expect(documentDetailsFromOscal({ catalog: { metadata: { props: [{ name, value: 'V' }] } } })[key]).toEqual(['V']));
  names('targetGroups', SCOPE_PROP_NAMES.targetAudience);
  names('norms', SCOPE_PROP_NAMES.norm);
});
