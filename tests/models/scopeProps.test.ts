/**
 * BSI scope properties and review status in document metadata (ADR-0069): read in every spelling BSI used,
 * written in today's, nothing else touched. Covers TEST-SCOPE-01.
 */
import { describe, expect, it } from 'vitest';
import {
  COMPONENT_DEFINITION_SCOPE,
  PROFILE_SCOPE,
  SCOPE_PROP_NAMES,
  getReferenceCatalog,
  getReviewStatus,
  getScope,
  withReferenceCatalog,
  withScope,
  type ScopeField,
} from '@/models/scopeProps';
import { checkBsiRules } from '@/data/bsiRules';
import { createBlankProfile } from '@/features/profiles/blank';
import { describeStructure } from '@/models/profileTailoring';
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

it('offers each document type what BSI allows for it (ADR-0088)', () => {
  expect(PROFILE_SCOPE).toEqual(['targetAudience', 'norm', 'product', 'securityLevel', 'targetObjects']);
  expect(COMPONENT_DEFINITION_SCOPE).toEqual(['targetAudience', 'norm', 'product']);
  expect(withScope(undefined, 'securityLevel', 'hoch')).toEqual([p('scope_security_level', 'hoch', BSI_PROPERTY_NS)]);
  expect(withScope(undefined, 'targetObjects', 'Server, Netze')).toEqual([p('scope-target-objects', 'Server, Netze', BSI_PROPERTY_NS)]);
});

it('the reference catalog is BSI’s `scope`; the word in another namespace is someone else’s (ADR-0088)', () => {
  const other = p('scope', '#x', 'https://vendor.example/ns');
  const set = withReferenceCatalog([other], '#r1');
  expect(set).toEqual([other, p('scope', '#r1', BSI_PROPERTY_NS)]);
  expect(getReferenceCatalog(set)).toBe('#r1');
  expect(getReferenceCatalog([other, p('scope', '#y')])).toBeUndefined();
  expect(withReferenceCatalog(set, '#r2')).toEqual([other, p('scope', '#r2', BSI_PROPERTY_NS)]);
  expect(withReferenceCatalog(set, '')).toEqual([other]);
});

it('BSI’s own rules accept what TALOS writes, where TALOS writes it (ADR-0088)', async () => {
  const metadata = (props: Prop[]) => ({ title: 'T', version: '1', 'oscal-version': '1.2.3', 'last-modified': '2026-12-01T12:00:00Z', remarks: 'r', 'document-ids': [{ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: '5d0c7b3e-48a9-4a6f-9b12-e3f6a1c8d702' }], props });
  const all = (fields: readonly ScopeField[]) => fields.reduce<Prop[]>((props, f) => withScope(props, f, 'x'), []);
  const findings = async (doc: unknown) => {
    const outcome = await checkBsiRules(doc, { fromLibrary: true });
    return outcome.status === 'checked' ? outcome.check.findings : outcome;
  };
  const profile = { ...createBlankProfile() };
  profile.metadata = { ...profile.metadata, props: all(PROFILE_SCOPE) };
  const props = describeStructure(profile).metadata.props!;
  expect(props.map((x) => x.name)).toContain('chapters-structure');
  expect(await findings({ profile: { uuid: 'b4e2c7a1-93d6-4f08-a1c5-6e7d2f90b8c3', metadata: metadata(props), imports: [{ href: '#x', 'include-all': {} }], merge: { 'as-is': true } } })).toEqual([]);
  const component = (list: Prop[]) => ({ 'component-definition': { uuid: '8c5e1a3f-b726-4d09-93f1-e04a6d7c2b58', metadata: metadata(list) } });
  expect(await findings(component(withReferenceCatalog(all(COMPONENT_DEFINITION_SCOPE), '#r')))).toEqual([]);
  // The rule that keeps the profile's fields out of component-definitions is BSI's.
  expect(await findings(component(withScope([], 'securityLevel', 'x')))).not.toEqual([]);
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
