/**
 * TALOS rules in the compliance service (PO decisions 2026-12-05/06, ADR-0040 §1a, ADR-0019
 * amendments): checkRecordCompliance / checkArtifactCompliance add the creator and SSP
 * import-profile findings to the schema issues (`source: 'talos'` vs `'schema'`). An unresolved
 * import-profile (severity error) makes the SSP non-compliant and blocks it as a workflow input; a
 * missing creator is a warning only — listed, never non-compliant, never blocked; the
 * import-profile resolution follows the workspace (a deleted profile is noticed without a new SSP
 * revision). Logged and counted.
 * Decision IDs: ADR-0001, ADR-0040, ADR-0019.
 * Covers TEST-TALOSRULE-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalUpload } from '@/data/fileIo';
import {
  _resetComplianceForTests,
  checkRecordCompliance,
  getComplianceStats,
  gateRecord,
} from '@/data/complianceCheck';
import { logger } from '@/shared/logger';
import type { Metadata } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';
import sspJson from './ssp-minimal.json';
import profileJson from './profile-minimal.json';
import catalogJson from './catalog-minimal.json';

const PROFILE_UUID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function withCreator(md: Metadata): Metadata {
  return {
    ...md,
    roles: [{ id: 'creator', title: 'Creator' }],
    parties: [{ uuid: '0c0c0c0c-0000-4000-8000-000000000001', type: 'person', name: 'Erika', emailAddresses: ['e@x.org'] }],
    responsibleParties: [{ roleId: 'creator', partyUuids: ['0c0c0c0c-0000-4000-8000-000000000001'] }],
  };
}

async function seedProfile(): Promise<void> {
  const { record } = parseOscalUpload<Profile>(JSON.stringify(profileJson));
  await ArtifactRepository.forType<Profile>('profile').create({
    ...record,
    uuid: PROFILE_UUID,
    artifact: { ...record.artifact, uuid: PROFILE_UUID },
  });
}

function sspRecord() {
  const { record } = parseOscalUpload<SystemSecurityPlan>(JSON.stringify(sspJson));
  record.artifact.metadata = withCreator(record.artifact.metadata);
  return record;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('SSP import-profile in the compliance report', () => {
  it('resolves against the stored profiles → compliant', async () => {
    await seedProfile();
    const report = await checkRecordCompliance(sspRecord());
    expect(report).toMatchObject({ status: 'compliant', issues: [] });
  });

  it('a deleted profile is noticed on the next check of the same SSP revision', async () => {
    await seedProfile();
    const record = sspRecord();
    expect((await checkRecordCompliance(record)).status).toBe('compliant');
    await ArtifactRepository.forType('profile').delete(PROFILE_UUID);
    const report = await checkRecordCompliance(record);
    expect(report.status).toBe('non-compliant');
    expect(report.issues).toEqual([
      {
        pointer: '/system-security-plan/import-profile/href',
        path: [{ key: 'import-profile' }, { key: 'href' }],
        code: 'import-profile-unresolved',
        params: { href: `#${PROFILE_UUID}` },
        source: 'talos',
        severity: 'error',
      },
    ]);
  });

  it('an unresolved import-profile blocks the SSP as a workflow input (gate)', async () => {
    const decision = await gateRecord(sspRecord(), 'ssp-import-profile');
    expect(decision.usable).toBe(false);
  });
});

describe('creator rule in the compliance report', () => {
  it('a schema-valid catalog without a creator is compliant with a warning and accepted by the gate (PO 2026-12-06)', async () => {
    const { record } = parseOscalUpload<Catalog>(JSON.stringify(catalogJson));
    const report = await checkRecordCompliance(record);
    expect(report.status).toBe('compliant');
    expect(report.issues.map((i) => [i.code, i.source, i.severity])).toEqual([['creator-missing', 'talos', 'warning']]);
    expect((await gateRecord(record, 'profile-import')).usable).toBe(true);
    expect(getComplianceStats().gateBlocked).toBe(0);
    expect(getComplianceStats().gateAllowed).toBe(1);
  });

  it('an SSP without a creator but with a resolving import-profile is compliant and usable', async () => {
    await seedProfile();
    const { record } = parseOscalUpload<SystemSecurityPlan>(JSON.stringify(sspJson));
    const report = await checkRecordCompliance(record);
    expect(report.status).toBe('compliant');
    expect(report.issues.map((i) => i.code)).toEqual(['creator-missing']);
    expect((await gateRecord(record, 'ssp-import-profile')).usable).toBe(true);
  });

  it('schema issues are tagged `schema`, rule issues `talos`, schema issues first', async () => {
    const record = sspRecord();
    record.artifact.metadata = { ...record.artifact.metadata, responsibleParties: [], version: '' };
    const report = await checkRecordCompliance(record);
    expect(report.issues.map((i) => `${i.source}:${i.code}:${i.severity ?? 'error'}`)).toEqual([
      'schema:empty:error',
      'talos:creator-missing:warning',
      'talos:import-profile-unresolved:error',
    ]);
  });

  it('counts checks with TALOS-rule findings and warnings and logs their numbers', async () => {
    const { record } = parseOscalUpload<Catalog>(JSON.stringify(catalogJson));
    record.artifact.metadata = { ...record.artifact.metadata, version: '' };
    await checkRecordCompliance(record);
    expect(getComplianceStats().talosRuleViolations).toBe(1);
    expect(getComplianceStats().withWarnings).toBe(1);
    const log = logger.getBuffer().filter((r) => r.message === 'OSCAL compliance check: not compliant').at(-1);
    expect(log).toMatchObject({ decisionIds: ['ADR-0040'], context: { talosIssues: 1, schemaIssues: 1, warnings: 1 } });
  });
});
