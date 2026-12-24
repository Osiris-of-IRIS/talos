/**
 * Applying bootstrap results with a baseline and safe re-runs (ADR-0053, PO decisions Q6/Q7
 * 2026-11-16, Q2–Q4 2026-12-13): generated profiles are created once and updated by correlation
 * key (tailoring kept), every SSP's import-profile resolves to its baseline, and a re-run either
 * merges by control-id ("update") or resets content in place ("recreate"), keeping uuid and
 * document-id. Integration against fake IndexedDB.
 * Covers TEST-BOOTSTRAP-08, TEST-BOOTSTRAP-11 (include-all profile).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { resolveSspImportProfile } from '@/data/talosRules';
import { logger } from '@/shared/logger';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Profile } from '@/models/profile';
import { getTalosProp, TALOS_PROP } from '@/models/talosProps';
import { applyBootstrapPlans, existingBootstrapSsps } from '@/features/bootstrap/applyPlans';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildControlImplementationFromIds,
  type BootstrapProfilePlan,
  type BootstrapSspPlan,
} from '@/features/bootstrap/planBuilders';
import {
  assetCorrelationKey,
  categoryCorrelationKey,
} from '@/features/bootstrap/bootstrapProvenance';
import type { Asset } from '@/models/asset';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';
import { getScope, withScope } from '@/models/scopeProps';

// adr_refs: ["ADR-0053", "ADR-0026", "ADR-0043", "ADR-0044"]

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const CATALOG_UUID = 'cccccccc-0000-4000-8000-000000000002';
const CATEGORY = '19c946fc-e991-44ee-87c5-7bbe5d5aaf55';
const ASSET: Asset = {
  assetId: 'S001',
  name: 'Domänen-Controller',
  assetType: 'server',
  description: 'AD-DC',
  securitySensitivityLevel: 'hoch',
  informationTypes: 'Identitätsdaten',
};
const SSP_KEY = assetCorrelationKey(ASSET.assetId);
const PROFILE_KEY = categoryCorrelationKey(CATEGORY);

function profilePlan(controlIds: string[]): BootstrapProfilePlan {
  return {
    correlationKey: PROFILE_KEY,
    title: 'Kernel — Hostsysteme',
    catalogUuid: CATALOG_UUID,
    catalogTitle: 'Kernel',
    controlIds,
  };
}

function sspPlan(controlIds: string[]): BootstrapSspPlan {
  return {
    correlationKey: SSP_KEY,
    systemCharacteristics: buildAssetSystemCharacteristics(ASSET, SSP_KEY),
    controlImplementation: buildControlImplementationFromIds('generated', controlIds),
    inventoryItems: [buildAssetInventoryItem(ASSET, undefined)],
    baseline: { kind: 'generated', correlationKey: PROFILE_KEY },
  };
}

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const profileRepo = () => ArtifactRepository.forType<Profile>('profile');

async function onlySsp() {
  const all = await sspRepo().getAll();
  expect(all).toHaveLength(1);
  return all[0]!;
}

/** Simulate an analyst: status + remarks on A.1 via a by-component, a remark on the orphan-to-be. */
async function handEdit() {
  const record = await onlySsp();
  const ssp = structuredClone(record.artifact);
  for (const ir of ssp.controlImplementation.implementedRequirements) {
    if (ir.controlId === 'A.1') {
      ir.byComponents = [
        {
          componentUuid: 'comp-1',
          uuid: 'bc-1',
          description: 'Firewall team',
          implementationStatus: { state: 'implemented', remarks: 'Verified.' },
        },
      ];
    }
    if (ir.controlId === 'OLD.1') ir.remarks = 'Still relevant for us.';
  }
  ssp.metadata.lastModified = '2020-01-01T00:00:00Z';
  await sspRepo().update(record.uuid, ssp);
  return record;
}

describe('applyBootstrapPlans — baseline profiles', () => {
  it('creates the generated profile (TALOS provenance prop, catalog via back-matter) and points the SSP at it', async () => {
    const result = await applyBootstrapPlans([sspPlan(['A.1'])], {
      profiles: [profilePlan(['A.1', 'A.2'])],
    });
    expect(result).toMatchObject({
      created: 1,
      updated: 0,
      profilesCreated: 1,
      profilesUpdated: 0,
    });

    const profiles = await profileRepo().getAll();
    expect(profiles).toHaveLength(1);
    const profile = profiles[0]!.artifact;
    expect(getTalosProp(profile.metadata.props, TALOS_PROP.bootstrapSource)).toBe(PROFILE_KEY);
    expect(profile.metadata.title).toBe('Kernel — Hostsysteme');
    expect(profile.imports).toHaveLength(1);
    expect(profile.imports[0]!.includeControls).toEqual([{ withIds: ['A.1', 'A.2'] }]);
    const resourceUuid = profile.imports[0]!.href.slice(1);
    const resource = profile.backMatter?.resources?.find((r) => r.uuid === resourceUuid);
    expect(resource?.documentIds?.[0]?.identifier).toBe(CATALOG_UUID);

    const ssp = (await onlySsp()).artifact;
    const resolution = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, profiles);
    expect(resolution).toMatchObject({ status: 'workspace' });
    expect(resolution.status === 'workspace' && resolution.profile.uuid).toBe(profiles[0]!.uuid);
  });

  it('points an SSP at an existing workspace profile (NIST-style baseline)', async () => {
    await profileRepo().create({
      uuid: 'bbbbbbbb-0000-4000-8000-0000000000b1',
      type: 'profile',
      origin: 'user',
      artifact: {
        uuid: 'bbbbbbbb-0000-4000-8000-0000000000b1',
        metadata: {
          title: 'Picked',
          version: '1.0.0',
          oscalVersion: '1.2.3',
          lastModified: '2026-12-13T10:00:00Z',
        },
        imports: [{ href: `#${CATALOG_UUID}`, includeAll: {} }],
      },
    });
    const plan = {
      ...sspPlan(['A.1']),
      baseline: {
        kind: 'profile' as const,
        profileUuid: 'bbbbbbbb-0000-4000-8000-0000000000b1',
        title: 'Picked',
      },
    };
    await applyBootstrapPlans([plan]);
    const ssp = (await onlySsp()).artifact;
    const resolution = resolveSspImportProfile(
      ssp.importProfile,
      ssp.backMatter,
      await profileRepo().getAll(),
    );
    expect(resolution.status === 'workspace' && resolution.profile.uuid).toBe(
      'bbbbbbbb-0000-4000-8000-0000000000b1',
    );
  });

  it('says which target objects the profile is for, and keeps what the user wrote there (ADR-0088)', async () => {
    const plan = { ...profilePlan(['A.1']), targetObjects: 'Hostsysteme' };
    const only = async () => (await profileRepo().getAll())[0]!;
    const scope = async () => getScope((await only()).artifact.metadata.props, 'targetObjects');
    // A profile of an earlier run without it gets it.
    await applyBootstrapPlans([], { profiles: [profilePlan(['A.1'])] });
    expect(await scope()).toBe('');
    await applyBootstrapPlans([], { profiles: [plan] });
    expect(await scope()).toBe('Hostsysteme');
    expect((await only()).artifact.metadata.props).toContainEqual({ name: 'chapters-structure', value: 'AS-IS', ns: BSI_PROPERTY_NS });

    const edited = structuredClone((await only()).artifact);
    edited.metadata.props = withScope(edited.metadata.props, 'targetObjects', 'Hostsysteme, Webserver');
    await profileRepo().update((await only()).uuid, edited);
    await applyBootstrapPlans([], { profiles: [plan] });
    expect(await scope()).toBe('Hostsysteme, Webserver');
  });

  it('on re-run updates the generated profile in place: new selection, tailoring and title kept, no duplicate', async () => {
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [profilePlan(['A.1'])] });
    const [stored] = await profileRepo().getAll();
    const tailored = structuredClone(stored!.artifact);
    tailored.metadata.title = 'Our host baseline';
    tailored.imports[0]!.excludeControls = [{ withIds: ['A.9'] }];
    tailored.modify = { setParameters: [{ paramId: 'p1', values: ['30'] }] };
    tailored.metadata.lastModified = '2020-01-01T00:00:00Z';
    await profileRepo().update(stored!.uuid, tailored);

    const result = await applyBootstrapPlans([sspPlan(['A.1', 'A.2'])], {
      profiles: [profilePlan(['A.1', 'A.2'])],
      mode: 'update',
    });
    expect(result).toMatchObject({ profilesCreated: 0, profilesUpdated: 1 });

    const profiles = await profileRepo().getAll();
    expect(profiles).toHaveLength(1);
    const p = profiles[0]!.artifact;
    expect(p.imports[0]!.includeControls).toEqual([{ withIds: ['A.1', 'A.2'] }]);
    expect(p.imports[0]!.excludeControls).toEqual([{ withIds: ['A.9'] }]);
    expect(p.modify).toEqual({ setParameters: [{ paramId: 'p1', values: ['30'] }] });
    expect(p.metadata.title).toBe('Our host baseline');
    expect(p.metadata.lastModified).not.toBe('2020-01-01T00:00:00Z');
  });
});

describe('applyBootstrapPlans — Single-System shared profile (ADR-0054 §6)', () => {
  it('an include-all profile plan creates a profile that includes all controls of the catalog', async () => {
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [{ ...profilePlan([]), includeAll: true }] });
    const [p] = await profileRepo().getAll();
    expect(p!.artifact.imports[0]!.includeAll).toEqual({});
    expect(p!.artifact.imports[0]!.includeControls).toBeUndefined();
  });
});

describe('applyBootstrapPlans — re-run modes', () => {
  it('counts the SSPs a run would touch (for the re-run question)', async () => {
    expect((await existingBootstrapSsps([sspPlan(['A.1'])], [])).existing).toBe(0);
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [profilePlan(['A.1'])] });
    expect((await existingBootstrapSsps([sspPlan(['A.1'])], [])).existing).toBe(1);
  });

  it('"update" merges by control-id: keeps status and remarks, adds new, keeps edited orphans, updates last-modified', async () => {
    await applyBootstrapPlans([sspPlan(['A.1', 'OLD.1', 'OLD.2'])], {
      profiles: [profilePlan(['A.1', 'OLD.1', 'OLD.2'])],
    });
    const before = await handEdit();
    const a1Uuid = before.artifact.controlImplementation.implementedRequirements.find(
      (r) => r.controlId === 'A.1',
    )!.uuid;

    const result = await applyBootstrapPlans([sspPlan(['A.1', 'A.2'])], {
      profiles: [profilePlan(['A.1', 'A.2'])],
      mode: 'update',
    });
    expect(result).toMatchObject({ created: 0, updated: 1, keptControls: 1 });

    const after = await onlySsp();
    expect(after.uuid).toBe(before.uuid);
    const irs = after.artifact.controlImplementation.implementedRequirements;
    expect(irs.map((r) => r.controlId)).toEqual(['A.1', 'A.2', 'OLD.1']); // OLD.2 untouched -> removed
    expect(irs[0]!.uuid).toBe(a1Uuid);
    expect(irs[0]!.byComponents?.[0]?.implementationStatus).toEqual({
      state: 'implemented',
      remarks: 'Verified.',
    });
    expect(irs[2]!.remarks).toBe('Still relevant for us.');
    expect(after.artifact.metadata.lastModified).not.toBe('2020-01-01T00:00:00Z');
  });

  describe('"update" and what the user typed about the system (ADR-0053 §3a)', () => {
    const run = (asset: Asset = ASSET) =>
      applyBootstrapPlans([{ ...sspPlan(['A.1']), systemCharacteristics: buildAssetSystemCharacteristics(asset, SSP_KEY), inventoryItems: [buildAssetInventoryItem(asset, undefined)] }], {
        profiles: [profilePlan(['A.1'])],
      });
    const edit = async (change: (ssp: SystemSecurityPlan) => void) => {
      const next = structuredClone((await onlySsp()).artifact);
      change(next);
      await sspRepo().update(next.uuid, next);
    };
    const characteristics = async () => (await onlySsp()).artifact.systemCharacteristics;

    it('keeps scope, description, status, title and information types', async () => {
      await run();
      await edit((ssp) => {
        ssp.metadata.title = 'DC Bonn';
        ssp.systemCharacteristics.description = 'Two servers, one per site.';
        ssp.systemCharacteristics.authorizationBoundary = { description: 'Up to the firewall.' };
        ssp.systemCharacteristics.status = { state: 'under-development', remarks: 'Until March.' };
        ssp.systemCharacteristics.systemInformation.informationTypes.push({ title: 'Logs', description: 'Sign-ins of 90 days' });
      });
      await run({ ...ASSET, informationTypes: 'Identitätsdaten, Zertifikate', securitySensitivityLevel: 'normal' });
      expect((await onlySsp()).artifact.metadata.title).toBe('DC Bonn');
      const sc = await characteristics();
      expect(sc).toMatchObject({
        description: 'Two servers, one per site.',
        authorizationBoundary: { description: 'Up to the firewall.' },
        status: { state: 'under-development', remarks: 'Until March.' },
        securitySensitivityLevel: 'normal',
      });
      expect(sc.systemInformation.informationTypes.map((i) => [i.title, i.description])).toEqual([
        ['Identitätsdaten', 'Identitätsdaten'],
        ['Logs', 'Sign-ins of 90 days'],
        ['Zertifikate', 'Zertifikate'],
      ]);
      expect(getTalosProp(sc.props, TALOS_PROP.bootstrapSource)).toBe(SSP_KEY);
    });

    it('what nobody edited follows the asset', async () => {
      await run();
      await run({ ...ASSET, name: 'DC 1', description: 'Moved to the new hall' });
      expect(await characteristics()).toMatchObject({ systemName: 'DC 1', description: 'Moved to the new hall' });
      expect((await onlySsp()).artifact.metadata.title).toBe('DC 1');
    });
  });

  it('says which SSPs of a run get another baseline (ADR-0053 §3a)', async () => {
    const profiles = [profilePlan(['A.1'])];
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles });
    expect(await existingBootstrapSsps([sspPlan(['A.1'])], profiles)).toEqual({ existing: 1, otherBaseline: [] });
    const picked = { ...sspPlan(['A.1']), baseline: { kind: 'profile' as const, profileUuid: 'bbbbbbbb-0000-4000-8000-0000000000b1', title: 'NIST moderate' } };
    expect(await existingBootstrapSsps([picked], [])).toEqual({
      existing: 1,
      otherBaseline: [{ ssp: 'Domänen-Controller', from: 'Kernel — Hostsysteme', to: 'NIST moderate' }],
    });
  });

  // Assessment plans name inventory items by uuid (ADR-0068 §3): a re-run must not give them new ones.
  it.each(['update', 'recreate'] as const)('"%s" keeps the uuid of the inventory item of the same asset', async (mode) => {
    const items = async () => (await onlySsp()).artifact.systemImplementation.inventoryItems!;
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [profilePlan(['A.1'])] });
    const [before] = await items();
    const next = sspPlan(['A.1']);
    const other = buildAssetInventoryItem({ ...ASSET, assetId: 'S002' }, undefined);
    next.inventoryItems = [{ ...next.inventoryItems![0]!, description: 'Renamed' }, other];
    await applyBootstrapPlans([next], { profiles: [profilePlan(['A.1'])], mode });
    expect((await items()).map((i) => [i.uuid, i.description])).toEqual([
      [before!.uuid, 'Renamed'],
      [other.uuid, 'AD-DC'],
    ]);
  });

  it('defaults to "update" when no mode is given', async () => {
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [profilePlan(['A.1'])] });
    await handEdit();
    await applyBootstrapPlans([sspPlan(['A.1'])], { profiles: [profilePlan(['A.1'])] });
    const ir = (await onlySsp()).artifact.controlImplementation.implementedRequirements[0]!;
    expect(ir.byComponents).toHaveLength(1);
  });

  it('"recreate" resets content in place: same uuid and document-id, hand edits and hand-added components gone', async () => {
    await applyBootstrapPlans([sspPlan(['A.1', 'OLD.1'])], {
      profiles: [profilePlan(['A.1', 'OLD.1'])],
    });
    const before = await handEdit();
    const withComponent = structuredClone((await onlySsp()).artifact);
    withComponent.systemImplementation.components.push({
      uuid: 'sc-hand',
      type: 'software',
      title: 'Hand-added',
      description: '',
      status: { state: 'operational' },
    });
    await sspRepo().update(before.uuid, withComponent);

    const result = await applyBootstrapPlans([sspPlan(['A.1', 'A.2'])], {
      profiles: [profilePlan(['A.1', 'A.2'])],
      mode: 'recreate',
    });
    expect(result).toMatchObject({ created: 0, updated: 1, keptControls: 0 });

    const after = await onlySsp();
    expect(after.uuid).toBe(before.uuid);
    expect(after.artifact.uuid).toBe(before.artifact.uuid);
    expect(after.artifact.metadata.documentIds).toEqual(before.artifact.metadata.documentIds);
    expect(after.artifact.systemCharacteristics.systemIds).toEqual(
      before.artifact.systemCharacteristics.systemIds,
    );
    const irs = after.artifact.controlImplementation.implementedRequirements;
    expect(irs.map((r) => r.controlId)).toEqual(['A.1', 'A.2']);
    expect(irs[0]!.byComponents).toBeUndefined();
    expect(after.artifact.systemImplementation.components.some((c) => c.uuid === 'sc-hand')).toBe(
      false,
    );
    expect(after.artifact.metadata.lastModified).not.toBe('2020-01-01T00:00:00Z');
    // Still points at its baseline profile.
    const resolution = resolveSspImportProfile(
      after.artifact.importProfile,
      after.artifact.backMatter,
      await profileRepo().getAll(),
    );
    expect(resolution.status).toBe('workspace');
  });

  it('logs one structured record per run with mode, counts and duration', async () => {
    const before = logger.getBuffer().length;
    await applyBootstrapPlans([sspPlan(['A.1'])], {
      profiles: [profilePlan(['A.1'])],
      mode: 'update',
    });
    const record = logger
      .getBuffer()
      .slice(before)
      .find((r) => r.message === 'Bootstrap plans applied');
    expect(record).toBeDefined();
    expect(record!.decisionIds).toContain('ADR-0053');
    expect(record!.context).toMatchObject({
      mode: 'update',
      created: 1,
      updated: 0,
      profilesCreated: 1,
      keptControls: 0,
    });
    expect(typeof record!.context!.durationMs).toBe('number');
  });
});
