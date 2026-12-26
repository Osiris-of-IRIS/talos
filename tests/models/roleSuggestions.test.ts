/**
 * Suggested roles for BSI's practices (ADR-0107): the user's own first, then OSCAL's. Decision IDs: ADR-0001, ADR-0107. Covers TEST-RESP-07.
 */
import { describe, expect, it } from 'vitest';
import { OSCAL_ROLES } from '@/models/roles';
import { SUGGESTED_PRACTICES, suggestedRole } from '@/models/roleSuggestions';
import { PEOPLE, ROLES } from '../../tools/community-institute-example/content';

const own = (...titles: string[]) => titles.map((title, i) => ({ id: `r${i}`, title }));
/** Of the practices without a role of the user. */
const OSCAL = { GC: 'information-system-security-officer', ASST: 'asset-administrator', TEST: 'configuration-management', SENS: 'information-system-security-officer', ARCH: 'network-operations', BER: 'asset-administrator', NOT: 'information-system-security-officer', DET: 'security-operations', REA: 'incident-response', KONF: 'configuration-management' };

it('without own roles: what OSCAL has, nothing for the others', () => {
  expect(Object.fromEntries(SUGGESTED_PRACTICES.map((p) => [p, suggestedRole(p, [])]).filter(([, r]) => r))).toEqual(OSCAL);
  expect(SUGGESTED_PRACTICES).toHaveLength(15);
  for (const id of Object.values(OSCAL)) expect(OSCAL_ROLES).toContain(id);
});

it('with the roles of the example', () => {
  expect(PEOPLE.length).toBeGreaterThan(0);
  const roles = ROLES.filter(([id]) => !OSCAL_ROLES.includes(id)).map(([id, title]) => ({ id, title }));
  expect(Object.fromEntries(SUGGESTED_PRACTICES.map((p) => [p, suggestedRole(p, roles)]))).toEqual({
    GC: 'information-system-security-officer', ASST: 'it-operations', PERS: 'hr', BES: 'purchasing', DLS: 'purchasing', TEST: 'it-operations', GEB: 'facility', SENS: 'information-system-security-officer',
    ARCH: 'it-operations', BER: 'it-operations', NOT: 'information-system-security-officer', DET: 'it-operations', REA: 'incident-response', KONF: 'it-operations', DEV: 'development',
  });
});

describe('titles', () => {
  it.each([
    ['KONF', ['Leitung IT', 'Konfigurationsmanagement'], 'r1'],
    ['KONF', ['IT operations'], 'r0'],
    ['KONF', ['Audit it all', 'Profit', 'Security'], 'configuration-management'],
    ['PERS', ['Informationssicherheitsbeauftragte Person'], undefined],
    ['PERS', ['HR'], 'r0'],
    ['PERS', ['Chris'], undefined],
    ['REA', ['Certification body', 'CERT'], 'r1'],
    ['REA', ['IT-Betrieb'], 'incident-response'],
    ['DLS', ['Einkauf', 'Lieferantenmanagement'], 'r1'],
    ['DEV', ['Personalentwicklung', 'Softwareentwicklung'], 'r1'],
    ['PERS', ['Softwareentwicklung', 'Personalentwicklung'], 'r1'],
    ['AC', ['IT-Betrieb'], undefined],
    // The officer watches over the operations and does not do them.
    ['KONF', ['IT-Sicherheitsbeauftragter'], 'configuration-management'],
    ['GC', ['IT-Sicherheitsbeauftragte'], 'r0'],
    ['NOT', ['Chief Information Security Officer'], 'r0'],
    ['ASST', ['IT Security Officer', 'IT operations'], 'r1'],
  ])('%s with %j', (practice, titles, expected) => expect(suggestedRole(practice, own(...titles))).toBe(expected));
});
