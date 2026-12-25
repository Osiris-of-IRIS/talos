/**
 * "Apply a change to other SSPs" propagation engine (T-512, ADR-0037). Covers TEST-SGRP-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetComplianceForTests } from '@/data/complianceCheck';
import { ArtifactRepository } from '@/data/artifactRepository';
import {
  propagationScopesFor,
  resolveScopeTargets,
  previewByComponentField,
  propagateByComponentField,
  propagateComponentImport,
} from '@/features/ssps/propagateChange';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import { importComponentFromDefinition } from '@/features/ssps/componentImport';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import type { SspGroup } from '@/models/sspGroup';

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

const cdUuid = 'cd-1';
const SHARED = 'cccccccc-0000-4000-8000-000000000001';
const sharedComponent: DefinedComponent = {
  uuid: SHARED,
  type: 'software',
  title: 'Shared Firewall',
  description: 'x',
};

function blankSsp(uuid: string, title: string): SystemSecurityPlan {
  return {
    uuid,
    metadata: { title, version: '1.0.0', oscalVersion: '1.2.2' },
    importProfile: { href: '' },
    systemCharacteristics: {} as SystemSecurityPlan['systemCharacteristics'],
    systemImplementation: { users: [], components: [] },
    controlImplementation: { description: '', implementedRequirements: [] },
  };
}

/** An SSP that already imported `sharedComponent` and wired it to `controlId` via a by-component. */
function sspWithWiredComponent(uuid: string, title: string, controlId: string, status?: string): SystemSecurityPlan {
  const ssp = blankSsp(uuid, title);
  const sc = importComponentFromDefinition(cdUuid, sharedComponent);
  ssp.systemImplementation.components.push(sc);
  ssp.controlImplementation.implementedRequirements.push({
    uuid: 'ir-1',
    controlId,
    byComponents: [
      {
        uuid: 'bc-1',
        componentUuid: sc.uuid,
        description: 'old description',
        ...(status ? { implementationStatus: { state: status } } : {}),
      },
    ],
  });
  return ssp;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('propagationScopesFor', () => {
  it('includes the asset-type scope when the SSP has one', () => {
    const ssp = blankSsp('s1', 'Source');
    ssp.systemImplementation.inventoryItems = [{ uuid: 'i1', description: 'x', props: [{ name: 'asset-type', value: 'router' }] }];
    const scopes = propagationScopesFor(ssp, []);
    expect(scopes).toEqual([{ kind: 'assetType', value: 'router', label: 'router' }]);
  });

  it('includes one scope per group the SSP belongs to, resolved to titles', () => {
    const ssp = blankSsp('s1', 'Source');
    setSspGroupIds(ssp, ['g1', 'g2']);
    const groups: SspGroup[] = [
      { uuid: 'g1', title: 'Berlin' },
      { uuid: 'g2', title: 'Munich' },
    ];
    expect(propagationScopesFor(ssp, groups)).toEqual([
      { kind: 'group', value: 'g1', label: 'Berlin' },
      { kind: 'group', value: 'g2', label: 'Munich' },
    ]);
  });

  it('silently drops a dangling group reference (group no longer exists)', () => {
    const ssp = blankSsp('s1', 'Source');
    setSspGroupIds(ssp, ['deleted-group']);
    expect(propagationScopesFor(ssp, [])).toEqual([]);
  });
});

describe('resolveScopeTargets', () => {
  it('asset-type scope matches other SSPs with the same asset type, excluding the source', () => {
    const source = blankSsp('s1', 'Source');
    const match = blankSsp('s2', 'Match');
    match.systemImplementation.inventoryItems = [{ uuid: 'i1', description: 'x', props: [{ name: 'asset-type', value: 'router' }] }];
    const noMatch = blankSsp('s3', 'NoMatch');
    noMatch.systemImplementation.inventoryItems = [{ uuid: 'i2', description: 'x', props: [{ name: 'asset-type', value: 'server' }] }];
    const all = [source, match, noMatch].map((artifact) => ({ uuid: artifact.uuid, type: 'systemSecurityPlan' as const, origin: 'user' as const, createdAt: '', updatedAt: '', artifact }));

    const targets = resolveScopeTargets({ kind: 'assetType', value: 'router', label: 'router' }, 's1', all, []);
    expect(targets.map((t) => t.uuid)).toEqual(['s2']);
  });

  it('group scope reaches SSPs in nested subgroups (descendant-inclusive)', () => {
    const groups: SspGroup[] = [
      { uuid: 'root', title: 'Root' },
      { uuid: 'child', title: 'Child', parentGroupUuid: 'root' },
    ];
    const inChild = blankSsp('s2', 'InChild');
    setSspGroupIds(inChild, ['child']);
    const unrelated = blankSsp('s3', 'Unrelated');
    const all = [blankSsp('s1', 'Source'), inChild, unrelated].map((artifact) => ({ uuid: artifact.uuid, type: 'systemSecurityPlan' as const, origin: 'user' as const, createdAt: '', updatedAt: '', artifact }));

    const targets = resolveScopeTargets({ kind: 'group', value: 'root', label: 'Root' }, 's1', all, groups);
    expect(targets.map((t) => t.uuid)).toEqual(['s2']);
  });
});

describe('propagateByComponentField', () => {
  it('updates status+description on every target that already has the control wired to the same shared component', async () => {
    const source = sspWithWiredComponent('s1', 'Source', 'CTRL-1', 'planned');
    const target = sspWithWiredComponent('s2', 'Target', 'CTRL-1');
    await sspRepo().create({ uuid: 's2', type: 'systemSecurityPlan', origin: 'user', artifact: target });

    const sourceComponent = source.systemImplementation.components[0]!;
    const result = await propagateByComponentField(
      sourceComponent,
      'CTRL-1',
      { state: 'implemented' },
      'new description',
      [{ uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target }],
    );

    expect(result.updated).toEqual(['Target']);
    expect(result.skipped).toEqual([]);
    const rec = (await sspRepo().get('s2'))!;
    const bc = rec.artifact.controlImplementation.implementedRequirements[0]!.byComponents![0]!;
    expect(bc.description).toBe('new description');
    expect(bc.implementationStatus).toEqual({ state: 'implemented' });
    expect(bc.props ?? []).toEqual([]);
  });

  it('skips a target missing the control-id, with a reason', async () => {
    const source = sspWithWiredComponent('s1', 'Source', 'CTRL-1');
    const target = blankSsp('s2', 'Target');
    const sourceComponent = source.systemImplementation.components[0]!;

    const result = await propagateByComponentField(sourceComponent, 'CTRL-1', { state: 'implemented' }, 'x', [
      { uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target },
    ]);

    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([{ title: 'Target', reason: 'control-missing' }]);
  });

  it('skips a target that has the control but not wired to the same shared component', async () => {
    const source = sspWithWiredComponent('s1', 'Source', 'CTRL-1');
    const target = blankSsp('s2', 'Target');
    target.controlImplementation.implementedRequirements.push({ uuid: 'ir-x', controlId: 'CTRL-1', byComponents: [] });
    const sourceComponent = source.systemImplementation.components[0]!;

    const result = await propagateByComponentField(sourceComponent, 'CTRL-1', { state: 'implemented' }, 'x', [
      { uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target },
    ]);

    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([{ title: 'Target', reason: 'component-not-wired' }]);
  });

  it('skips every target when the source component was never imported (no provenance to match on)', async () => {
    const handAuthored = { uuid: 'sc-1', type: 'software', title: 'Hand-authored', description: 'x', status: { state: 'operational' } };
    const target = blankSsp('s2', 'Target');

    const result = await propagateByComponentField(handAuthored, 'CTRL-1', { state: 'implemented' }, 'x', [
      { uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target },
    ]);

    expect(result.updated).toEqual([]);
    expect(result.skipped[0]?.reason).toBe('source-not-imported');
  });
});

describe('before "Apply to…" writes (ADR-0037 §5a)', () => {
  const store = (ssp: SystemSecurityPlan) => sspRepo().create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
  const source = sspWithWiredComponent('s1', 'Source', 'CTRL-1');
  const from = source.systemImplementation.components[0]!;

  it('names each change, old and new, and writes nothing', async () => {
    const target = await store(sspWithWiredComponent('s2', 'Target', 'CTRL-1', 'partial'));
    const preview = await previewByComponentField(from, 'CTRL-1', { state: 'implemented' }, 'new', [target]);
    expect(preview).toEqual({
      changes: [{ title: 'Target', before: { status: 'partial', description: 'old description' }, after: { status: 'implemented', description: 'new' } }],
      skipped: [],
    });
    expect((await sspRepo().get('s2'))!.artifact).toEqual(target.artifact);
  });

  it('leaves out an SSP that already says the same', async () => {
    const target = await store(sspWithWiredComponent('s2', 'Target', 'CTRL-1', 'implemented'));
    expect(await previewByComponentField(from, 'CTRL-1', { state: 'implemented' }, 'old description', [target])).toEqual({ changes: [], skipped: [{ title: 'Target', reason: 'already-the-same' }] });
    expect((await propagateByComponentField(from, 'CTRL-1', { state: 'implemented' }, 'old description', [target])).updated).toEqual([]);
    expect((await sspRepo().get('s2'))!.updatedAt).toBe(target.updatedAt);
  });

  it('writes on the stored SSP, not on the copy the page loaded, and into its history', async () => {
    const loaded = await store(sspWithWiredComponent('s2', 'Target', 'CTRL-1', 'partial'));
    const meanwhile = structuredClone(loaded.artifact);
    meanwhile.systemCharacteristics = { ...meanwhile.systemCharacteristics, description: 'edited in another tab' };
    await sspRepo().update('s2', meanwhile);
    await propagateByComponentField(from, 'CTRL-1', { state: 'implemented' }, 'new', [loaded], undefined, { sourceTitle: 'Source', controlLabel: 'BES.1' });
    const { artifact } = (await sspRepo().get('s2'))!;
    expect(artifact.systemCharacteristics.description).toBe('edited in another tab');
    expect(artifact.metadata.revisions?.[0]?.remarks).toBe('Applied from "Source": BES.1 (Shared Firewall), status partial → implemented, new description. Before: old description');
  });
});

describe('propagateComponentImport', () => {
  it('imports the component into a target that does not already have it', async () => {
    const target = blankSsp('s2', 'Target');
    await sspRepo().create({ uuid: 's2', type: 'systemSecurityPlan', origin: 'user', artifact: target });

    const result = await propagateComponentImport(cdUuid, sharedComponent, [
      { uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target },
    ]);

    expect(result.updated).toEqual(['Target']);
    const rec = (await sspRepo().get('s2'))!;
    expect(rec.artifact.systemImplementation.components).toHaveLength(1);
    expect(rec.artifact.systemImplementation.components[0]!.title).toBe('Shared Firewall');
  });

  it('skips a target that already has this shared component (matched by origin, not title)', async () => {
    const target = sspWithWiredComponent('s2', 'Target', 'CTRL-1');

    const result = await propagateComponentImport(cdUuid, sharedComponent, [
      { uuid: 's2', type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact: target },
    ]);

    expect(result.updated).toEqual([]);
    expect(result.skipped).toEqual([{ title: 'Target', reason: 'already-has-component' }]);
  });
});

// ADR-0063: two SSPs may name one component-definition differently — the shipped example by the uuid
// BSI's file came with, an SSP wired in TALOS by the uuid of the adopted record.
describe('one shared component, named by different uuids', () => {
  const RECORD = '99999999-9999-4999-8999-999999999999';
  const FILE = '88888888-8888-4888-8888-888888888888';

  async function adopt() {
    await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({
      uuid: RECORD,
      type: 'componentDefinition',
      origin: 'user',
      identity: { sourceUuids: [FILE] },
      artifact: {
        uuid: RECORD,
        metadata: { title: 'CD', version: '1', oscalVersion: '1.2.3' },
        components: [sharedComponent],
      },
    });
  }
  /** As `adopt`, but valid: only such a component-definition feeds an SSP (ADR-0040). */
  async function adoptCompliant() {
    const artifact = {
      uuid: RECORD,
      metadata: { title: 'CD', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-20T10:00:00Z' },
      components: [sharedComponent],
    };
    await ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({ uuid: RECORD, type: 'componentDefinition', origin: 'user', artifact });
  }
  function wiredBy(cd: string, uuid: string) {
    const ssp = sspWithWiredComponent(uuid, uuid, 'AC-1');
    ssp.systemImplementation.components = ssp.systemImplementation.components.map((c) => ({
      ...importComponentFromDefinition(cd, sharedComponent),
      uuid: c.uuid,
    }));
    return ssp;
  }

  it('propagates status and description between them', async () => {
    await adopt();
    const source = wiredBy(FILE, 'src');
    const target = await sspRepo().create({ uuid: 'tgt', type: 'systemSecurityPlan', origin: 'user', artifact: wiredBy(RECORD, 'tgt') });
    const r = await propagateByComponentField(source.systemImplementation.components[0]!, 'AC-1', { state: 'implemented' }, 'new', [target], source.backMatter);
    expect(r.updated).toEqual(['tgt']);
  });

  it('keeps equal component uuids of different component-definitions apart', async () => {
    const OTHER = '66666666-6666-4666-8666-666666666666';
    const source = wiredBy(RECORD, 'src');
    const target = await sspRepo().create({ uuid: 'oth', type: 'systemSecurityPlan', origin: 'user', artifact: wiredBy(OTHER, 'oth') });
    const r = await propagateByComponentField(source.systemImplementation.components[0]!, 'AC-1', { state: 'implemented' }, 'new', [target]);
    expect(r).toEqual({ updated: [], skipped: [{ title: 'oth', reason: 'component-not-wired' }] });
  });

  // ADR-0102 §2: "Apply to…" creates the missing link, after the preview has said so.
  describe('a target without the link', () => {
    const wireless = (uuid: string, withComponent: boolean) => {
      const ssp = withComponent ? wiredBy(RECORD, uuid) : blankSsp(uuid, uuid);
      ssp.controlImplementation.implementedRequirements = [{ uuid: 'ir', controlId: 'AC-1' }];
      return ssp;
    };
    const store = (artifact: SystemSecurityPlan) => sspRepo().create({ uuid: artifact.uuid, type: 'systemSecurityPlan', origin: 'user', artifact });

    it.each([true, false])('gets it, and the component if it lacks that (has it: %s)', async (has) => {
      await adoptCompliant();
      const from = wiredBy(RECORD, 'src').systemImplementation.components[0]!;
      const target = await store(wireless('tgt', has));
      const preview = await previewByComponentField(from, 'AC-1', { state: 'implemented' }, 'new', [target]);
      expect(preview.changes).toEqual([{ title: 'tgt', creates: has ? 'link' : 'component', before: { status: undefined, description: '' }, after: { status: 'implemented', description: 'new' } }]);
      expect((await sspRepo().get('tgt'))!.artifact).toEqual(target.artifact);
      expect((await propagateByComponentField(from, 'AC-1', { state: 'implemented' }, 'new', [target])).updated).toEqual(['tgt']);
      const { artifact } = (await sspRepo().get('tgt'))!;
      const [component] = artifact.systemImplementation.components;
      expect(artifact.systemImplementation.components).toHaveLength(1);
      expect(artifact.controlImplementation.implementedRequirements[0]!.byComponents).toEqual([
        { uuid: expect.any(String), componentUuid: component!.uuid, description: 'new', implementationStatus: { state: 'implemented' } },
      ]);
      expect(artifact.metadata.revisions?.[0]?.remarks).toContain('linked');
    });

    it('never adds a control, and nothing from a component-definition that is not OSCAL-compliant', async () => {
      await adopt(); // without last-modified
      const from = wiredBy(RECORD, 'src').systemImplementation.components[0]!;
      const target = await store(wireless('tgt', false));
      expect((await previewByComponentField(from, 'AC-1', undefined, 'new', [target])).skipped).toEqual([{ title: 'tgt', reason: 'component-not-wired' }]);
      const without = await store(blankSsp('none', 'none'));
      expect((await previewByComponentField(from, 'AC-1', undefined, 'new', [without])).skipped).toEqual([{ title: 'none', reason: 'control-missing' }]);
    });
  });

  it('does not import the component a second time, and links a new import', async () => {
    await adopt();
    const has = await sspRepo().create({ uuid: 'has', type: 'systemSecurityPlan', origin: 'user', artifact: wiredBy(FILE, 'has') });
    const not = await sspRepo().create({ uuid: 'not', type: 'systemSecurityPlan', origin: 'user', artifact: blankSsp('not', 'not') });
    const r = await propagateComponentImport(RECORD, sharedComponent, [has, not]);
    expect(r.skipped).toEqual([{ title: 'has', reason: 'already-has-component' }]);
    const stored = (await sspRepo().get('not'))!.artifact;
    expect(stored.systemImplementation.components[0]!.links?.[0]?.rel).toBe('imported-from');
    expect(stored.backMatter?.resources).toHaveLength(1);
  });
});
