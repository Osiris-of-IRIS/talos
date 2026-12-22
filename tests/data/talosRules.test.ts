/**
 * TALOS compliance rules on top of the OSCAL JSON schema (PO decisions 2026-12-05/06):
 *  - the ADR-0019 creator rule is reported for every model as a *warning* (2026-12-06): listed,
 *    but not a compliance failure and never a gate block;
 *  - an SSP's import-profile must be non-empty and resolve (definition in ADR-0040 §1a).
 * Issues carry `source: 'talos'`, a JSON pointer into the export document and a localizable code.
 * Decision IDs: ADR-0001, ADR-0040, ADR-0019.
 * Covers TEST-TALOSRULE-01.
 */
import { describe, it, expect } from 'vitest';
import { talosRuleFindings, resolveSspImportProfile } from '@/data/talosRules';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Metadata } from '@/models/oscalBase';
import type { StoredArtifact } from '@/data/db';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';

const PROFILE_UUID = '11111111-2222-4333-8444-555555555555';

function profileRecord(uuid = PROFILE_UUID, title = 'Kernel Baseline'): StoredArtifact<Profile> {
  return {
    uuid,
    type: 'profile',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid,
      metadata: { title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-05T00:00:00Z' },
      imports: [{ href: '#x', includeAll: {} }],
    } as Profile,
  };
}

function creatorMetadata(md: Metadata, email = 'jane@example.org'): Metadata {
  return {
    ...md,
    roles: [{ id: 'creator', title: 'Creator' }],
    parties: [
      { uuid: '0c0c0c0c-0000-4000-8000-000000000001', type: 'organization', name: 'Org' },
      { uuid: '0c0c0c0c-0000-4000-8000-000000000002', type: 'person', name: 'Jane', emailAddresses: email ? [email] : [] },
    ],
    responsibleParties: [{ roleId: 'creator', partyUuids: ['0c0c0c0c-0000-4000-8000-000000000002'] }],
  };
}

function ssp(href: string, extra: Partial<SystemSecurityPlan> = {}): SystemSecurityPlan {
  const s = createBlankSsp();
  s.metadata = creatorMetadata(s.metadata);
  s.importProfile = { href };
  return { ...s, ...extra };
}

describe('creator rule (ADR-0019) as a warning finding, every model', () => {
  it('no creator → creator-missing at metadata/responsible-parties', () => {
    const s = createBlankSsp();
    s.importProfile.href = `#${PROFILE_UUID}`;
    expect(talosRuleFindings('systemSecurityPlan', s, { documents: [profileRecord()] })).toEqual([
      { pointer: '/system-security-plan/metadata/responsible-parties', code: 'creator-missing', params: {}, severity: 'warning' },
    ]);
  });

  it('points a per-party problem at the party field, with the party label', () => {
    const s = ssp(`#${PROFILE_UUID}`);
    s.metadata = creatorMetadata(s.metadata, '');
    expect(talosRuleFindings('systemSecurityPlan', s, { documents: [profileRecord()] })).toEqual([
      {
        pointer: '/system-security-plan/metadata/parties/1/email-addresses',
        code: 'creator-party-no-email',
        params: { label: 'Jane' },
        severity: 'warning',
      },
    ]);
  });

  it('applies to catalogs too (wrapper key of the model)', () => {
    const catalog = { uuid: 'c', metadata: { title: 't', version: '1', oscalVersion: '1.2.3', lastModified: 'x' } };
    expect(talosRuleFindings('catalog', catalog, {})).toEqual([
      { pointer: '/catalog/metadata/responsible-parties', code: 'creator-missing', params: {}, severity: 'warning' },
    ]);
  });

  it('a valid creator → no finding', () => {
    expect(talosRuleFindings('systemSecurityPlan', ssp(`#${PROFILE_UUID}`), { documents: [profileRecord()] })).toEqual([]);
  });
});

describe('SSP import-profile rule', () => {
  const at = '/system-security-plan/import-profile/href';
  const findings = (s: SystemSecurityPlan, profiles = [profileRecord()]) =>
    talosRuleFindings('systemSecurityPlan', s, { documents: profiles });

  it('empty (or blank) href → reference-empty', () => {
    expect(findings(ssp(''))).toEqual([{ pointer: at, code: 'reference-empty', params: {}, severity: 'error' }]);
    expect(findings(ssp('   '))).toEqual([{ pointer: at, code: 'reference-empty', params: {}, severity: 'error' }]);
  });

  it('#<uuid> of a stored profile (legacy direct reference) → resolved', () => {
    expect(findings(ssp(`#${PROFILE_UUID}`))).toEqual([]);
  });

  it('#<resource> whose document-id / title names a stored profile → resolved', () => {
    const viaDocId = ssp('#r1', {
      backMatter: { resources: [{ uuid: 'r1', title: 'x', documentIds: [{ scheme: 'http://www.oscal.io/oscal/dmi', identifier: PROFILE_UUID }] }] },
    });
    const viaTitle = ssp('#r2', { backMatter: { resources: [{ uuid: 'r2', title: 'Kernel Baseline' }] } });
    expect(findings(viaDocId)).toEqual([]);
    expect(findings(viaTitle)).toEqual([]);
  });

  it('the referenced profile was deleted → unresolved', () => {
    expect(findings(ssp(`#${PROFILE_UUID}`), [])).toEqual([
      { pointer: at, code: 'reference-unresolved', params: { name: `#${PROFILE_UUID}` }, severity: 'error' },
    ]);
  });

  it('a #fragment naming no resource and no stored profile → unresolved', () => {
    expect(findings(ssp('#nope'))[0]?.code).toBe('reference-unresolved');
  });

  it('a back-matter resource that names no stored profile and has no absolute rlink → unresolved', () => {
    const noLink = ssp('#r3', { backMatter: { resources: [{ uuid: 'r3', title: 'Elsewhere' }] } });
    const relative = ssp('#r4', { backMatter: { resources: [{ uuid: 'r4', title: 'E', rlinks: [{ href: 'profiles/p.json' }] }] } });
    expect(findings(noLink)[0]?.code).toBe('reference-unresolved');
    expect(findings(relative)[0]?.code).toBe('reference-unresolved');
  });

  it('an absolute URI (directly, or as a resource rlink) → external reference, accepted (not fetched, #8)', () => {
    expect(findings(ssp('https://example.org/profiles/kernel.json'))).toEqual([]);
    const viaRlink = ssp('#r5', {
      backMatter: { resources: [{ uuid: 'r5', title: 'E', rlinks: [{ href: 'https://example.org/p.json' }] }] },
    });
    expect(findings(viaRlink)).toEqual([]);
  });

  it('a relative path href → unresolved (TALOS documents have no base location)', () => {
    expect(findings(ssp('profile.json'))[0]?.code).toBe('reference-unresolved');
  });

  it('resolveSspImportProfile names how it resolved, for the editor', () => {
    expect(resolveSspImportProfile({ href: '' }, undefined, []).status).toBe('empty');
    expect(resolveSspImportProfile({ href: `#${PROFILE_UUID}` }, undefined, [profileRecord()])).toMatchObject({
      status: 'workspace',
      profile: { uuid: PROFILE_UUID },
    });
    expect(resolveSspImportProfile({ href: 'https://x.org/p.json' }, undefined, []).status).toBe('external');
    expect(resolveSspImportProfile({ href: '#gone' }, undefined, []).status).toBe('unresolved');
  });

  it('a profile has the same rule for its imports (ADR-0067, PO 2026-12-22)', () => {
    const profile = profileRecord().artifact;
    profile.metadata = creatorMetadata(profile.metadata);
    expect(talosRuleFindings('profile', profile, {})).toMatchObject([{ code: 'reference-unresolved', pointer: '/profile/imports/0/href' }]);
  });
});
