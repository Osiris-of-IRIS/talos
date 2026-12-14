/**
 * Applying bootstrap plans to the workspace `ssps` store: create-then-update idempotency
 * (ADR-0026), preserving hand-authored fields outside system-characteristics/control-implementation.
 * Covers TEST-BOOTSTRAP-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { updateUserSettings } from '@/data/userSettingsStore';
import { CREATOR_ROLE_ID } from '@/models/creator';
import type { SystemSecurityPlan } from '@/models/ssp';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import {
  buildAssetInventoryItem,
  buildAssetSystemCharacteristics,
  buildControlImplementation,
} from '@/features/bootstrap/planBuilders';
import { assetCorrelationKey } from '@/features/bootstrap/bootstrapProvenance';
import type { Asset } from '@/models/asset';
import type { Control } from '@/models/control';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const ASSET: Asset = {
  assetId: 'C001',
  name: 'Clients der Finanzbuchhaltung',
  assetType: 'client-pc',
  description: 'Desktop-PCs',
  securitySensitivityLevel: 'erhöht',
  informationTypes: 'Finanzdaten',
};

function control(id: string): Control {
  return { id, title: id };
}

describe('applyBootstrapPlans', () => {
  it('creates a new SSP for a plan with no prior correlation match', async () => {
    const key = assetCorrelationKey(ASSET.assetId);
    const plan = {
      correlationKey: key,
      systemCharacteristics: buildAssetSystemCharacteristics(ASSET, key),
      controlImplementation: buildControlImplementation('note', [control('A.1')]),
      inventoryItems: [buildAssetInventoryItem(ASSET, undefined)],
    };
    const result = await applyBootstrapPlans([plan]);
    expect(result).toMatchObject({ created: 1, updated: 0 });

    const all = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    expect(all).toHaveLength(1);
    expect(all[0]!.artifact.systemCharacteristics.systemName).toBe(ASSET.name);
    expect(all[0]!.artifact.controlImplementation.implementedRequirements[0]!.controlId).toBe('A.1');
    // Regression: metadata.title must be set too (createBlankSsp seeds it ''), otherwise the SSP
    // list page's <Link>{title}</Link> renders with no visible/clickable text.
    expect(all[0]!.artifact.metadata.title).toBe(ASSET.name);
    // ADR-0031: the generated inventory-item is written into system-implementation on create.
    expect(all[0]!.artifact.systemImplementation.inventoryItems).toHaveLength(1);
    expect(all[0]!.artifact.systemImplementation.inventoryItems![0]!.props).toEqual(
      expect.arrayContaining([{ name: 'asset-id', value: 'C001' }]),
    );
  });

  it('seeds the global default creator (ADR-0033) on create, but never re-applies it on a later update', async () => {
    await updateUserSettings({ creator: { name: 'Jane Doe', email: 'jane@example.com', uuid: '0f8fad5b-d9cb-469f-a165-70867728950e' } });
    const key = assetCorrelationKey(ASSET.assetId);
    const plan = {
      correlationKey: key,
      systemCharacteristics: buildAssetSystemCharacteristics(ASSET, key),
      controlImplementation: buildControlImplementation('note', [control('A.1')]),
    };
    await applyBootstrapPlans([plan]);

    const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const [created] = await repo.getAll();
    const rp = created!.artifact.metadata.responsibleParties?.find((r) => r.roleId === CREATOR_ROLE_ID);
    expect(rp?.partyUuids).toEqual(['0f8fad5b-d9cb-469f-a165-70867728950e']);
    expect(created!.artifact.metadata.parties?.[0]?.name).toBe('Jane Doe');

    // Simulate the analyst removing/changing the creator by hand after creation.
    await repo.update(created!.uuid, {
      ...created!.artifact,
      metadata: { ...created!.artifact.metadata, parties: [], responsibleParties: [] },
    });

    await applyBootstrapPlans([plan]); // re-run (update branch) — must not resurrect the default creator
    const [updated] = await repo.getAll();
    expect(updated!.artifact.metadata.responsibleParties ?? []).toEqual([]);
  });

  it('updates the same SSP in place on re-run (no duplicate), preserving hand-edited fields', async () => {
    const key = assetCorrelationKey(ASSET.assetId);
    const planV1 = {
      correlationKey: key,
      systemCharacteristics: buildAssetSystemCharacteristics(ASSET, key),
      controlImplementation: buildControlImplementation('note v1', [control('A.1')]),
    };
    await applyBootstrapPlans([planV1]);

    const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const [created] = await repo.getAll();
    // Simulate a hand-edit: an analyst added a system-implementation component in the SSP editor.
    await repo.update(created!.uuid, {
      ...created!.artifact,
      systemImplementation: {
        ...created!.artifact.systemImplementation,
        users: [],
        components: [
          {
            uuid: 'sc-1',
            type: 'software',
            title: 'Hand-added component',
            description: '',
            status: { state: 'operational' },
          },
        ],
      },
    });

    const planV2 = {
      correlationKey: key,
      systemCharacteristics: buildAssetSystemCharacteristics(ASSET, key),
      controlImplementation: buildControlImplementation('note v2', [control('A.1'), control('A.2')]),
      inventoryItems: [buildAssetInventoryItem(ASSET, undefined)],
    };
    const result = await applyBootstrapPlans([planV2]);
    expect(result).toMatchObject({ created: 0, updated: 1 });

    const all = await repo.getAll();
    expect(all).toHaveLength(1); // no duplicate
    expect(all[0]!.uuid).toBe(created!.uuid);
    expect(all[0]!.artifact.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual([
      'A.1',
      'A.2',
    ]);
    expect(all[0]!.artifact.systemImplementation.components).toHaveLength(1); // preserved
    // ADR-0031: inventory-items are regenerated on re-run, same convention as system-characteristics.
    expect(all[0]!.artifact.systemImplementation.inventoryItems).toHaveLength(1);
  });

  it('re-running heals a pre-fix SSP that was created with an empty metadata.title', async () => {
    const key = assetCorrelationKey(ASSET.assetId);
    const plan = {
      correlationKey: key,
      systemCharacteristics: buildAssetSystemCharacteristics(ASSET, key),
      controlImplementation: buildControlImplementation('note', [control('A.1')]),
    };
    await applyBootstrapPlans([plan]);

    // Simulate a pre-fix record: title never got set on create.
    const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const [created] = await repo.getAll();
    await repo.update(created!.uuid, { ...created!.artifact, metadata: { ...created!.artifact.metadata, title: '' } });
    expect((await repo.getAll())[0]!.artifact.metadata.title).toBe('');

    const result = await applyBootstrapPlans([plan]);
    expect(result).toMatchObject({ created: 0, updated: 1 });
    expect((await repo.getAll())[0]!.artifact.metadata.title).toBe(ASSET.name);
  });
});
