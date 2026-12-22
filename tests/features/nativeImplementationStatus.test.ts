/**
 * Native OSCAL `by-component.implementation-status` and TALOS-namespaced props across the features
 * that read or write them (ADR-0044; PO decisions 2026-11-16, 2026-11-18, 2026-12-07 Q1–Q3):
 * component import provenance, bootstrap correlation, SSP group membership, status + remarks,
 * "Apply to…" propagation, Control Coverage and schema validity of the export document.
 * Decision IDs: ADR-0044, ADR-0023, ADR-0026, ADR-0034, ADR-0037, ADR-0040. Covers TEST-NS-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { TALOS_NS } from '@/models/talosProps';
import {
  componentStaleness,
  getComponentProvenance,
  getImplementationStatus,
  getImplementationStatusRemarks,
  importComponentFromDefinition,
  refreshComponentFromSource,
  setImplementationStatus,
  setImplementationStatusRemarks,
} from '@/features/ssps/componentImport';
import { propagateByComponentField } from '@/features/ssps/propagateChange';
import { controlBucket } from '@/features/dashboard/controlCoverage';
import {
  findSspByCorrelationKey,
  getBootstrapSource,
  withBootstrapSource,
} from '@/features/bootstrap/bootstrapProvenance';
import { getSspGroupIds, setSspGroupIds } from '@/data/sspGroupMembership';
import { buildExportDocument } from '@/models/exportDocument';
import { loadSchemaValidator } from '@/models/schemaValidator';
import { parseOscalUpload } from '@/data/fileIo';
import sspJson from '../data/ssp-minimal.json';
import type { ByComponent, SystemSecurityPlan } from '@/models/ssp';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';

const source: DefinedComponent = { uuid: 'comp-1', type: 'software', title: 'nginx', description: 'Proxy.' };
const cdRecord = {
  uuid: 'cd-1',
  artifact: { uuid: 'cd-1', components: [source] },
} as unknown as StoredArtifact<ComponentDefinition>;

function bc(extra: Partial<ByComponent> = {}): ByComponent {
  return { uuid: 'bc-1', componentUuid: 'sc-1', description: '', ...extra };
}

describe('component import provenance (ADR-0023 §2 as amended by ADR-0044)', () => {
  it('writes the three provenance props in the TALOS namespace', () => {
    const sc = importComponentFromDefinition('cd-1', source);
    expect(sc.props).toHaveLength(3);
    for (const p of sc.props!) expect(p.ns).toBe(TALOS_NS);
  });

  it('refresh keeps the props namespaced', () => {
    const sc = refreshComponentFromSource(importComponentFromDefinition('cd-1', source), { ...source, title: 'nginx 2' });
    expect(sc.props!.every((p) => p.ns === TALOS_NS)).toBe(true);
    expect(getComponentProvenance(sc)?.componentUuid).toBe('comp-1');
  });

  it('refresh keeps a foreign prop of the same name untouched', () => {
    const imported = importComponentFromDefinition('cd-1', source);
    const foreign = { name: 'source-snapshot', value: 'theirs' };
    const sc = refreshComponentFromSource({ ...imported, props: [foreign, ...imported.props!] }, source);
    expect(sc.props).toContainEqual(foreign);
  });

  it('un-namespaced provenance props count as "not imported"', () => {
    const imported = importComponentFromDefinition('cd-1', source);
    const stripped = { ...imported, props: imported.props!.map(({ name, value }) => ({ name, value })) };
    expect(getComponentProvenance(stripped)).toBeUndefined();
    expect(componentStaleness(stripped, [cdRecord])).toBe('not-imported');
    expect(componentStaleness(imported, [cdRecord])).toBe('fresh');
  });
});

describe('native implementation-status (ADR-0023 §4 as amended by ADR-0044)', () => {
  it('setImplementationStatus writes the native field and no prop', () => {
    const next = setImplementationStatus(bc(), 'partial');
    expect(next.implementationStatus).toEqual({ state: 'partial' });
    expect(next.props ?? []).toEqual([]);
    expect(getImplementationStatus(next)).toBe('partial');
  });

  it('changing the state keeps existing remarks', () => {
    const next = setImplementationStatus(bc({ implementationStatus: { state: 'planned', remarks: 'Q3' } }), 'partial');
    expect(next.implementationStatus).toEqual({ state: 'partial', remarks: 'Q3' });
  });

  it('clearing the state removes the whole field (OSCAL requires state)', () => {
    const next = setImplementationStatus(bc({ implementationStatus: { state: 'planned', remarks: 'Q3' } }), undefined);
    expect(next).not.toHaveProperty('implementationStatus');
  });

  it('remarks are set, and removed when blank (PO Q2, 2026-12-07)', () => {
    const withState = setImplementationStatus(bc(), 'planned');
    const withRemarks = setImplementationStatusRemarks(withState, 'Rollout in Q3.');
    expect(getImplementationStatusRemarks(withRemarks)).toBe('Rollout in Q3.');
    expect(setImplementationStatusRemarks(withRemarks, '  ').implementationStatus).toEqual({ state: 'planned' });
  });

  it('remarks without a state are not stored', () => {
    expect(setImplementationStatusRemarks(bc(), 'orphan')).not.toHaveProperty('implementationStatus');
  });

  it('an old-form implementation-status prop is not read (PO Q3: no warning, no old form)', () => {
    expect(getImplementationStatus(bc({ props: [{ name: 'implementation-status', value: 'implemented' }] }))).toBeUndefined();
  });

  it('Control Coverage reads the native field', () => {
    const req = (b: ByComponent) => ({ uuid: 'r', controlId: 'C-1', byComponents: [b] });
    expect(controlBucket(req(bc({ implementationStatus: { state: 'implemented' } })))).toBe('implemented');
    expect(controlBucket(req(bc({ props: [{ name: 'implementation-status', value: 'implemented' }] })))).toBe('unspecified');
  });
});

describe('bootstrap correlation and SSP groups (ADR-0026, ADR-0037 as amended by ADR-0044)', () => {
  it('bootstrap-source is written namespaced and only the namespaced prop correlates', () => {
    const props = withBootstrapSource(undefined, 'isms');
    expect(props).toEqual([{ name: 'bootstrap-source', value: 'isms', ns: TALOS_NS }]);
    expect(getBootstrapSource([{ name: 'bootstrap-source', value: 'isms' }])).toBeUndefined();

    const record = (p: typeof props) =>
      ({ uuid: 'x', artifact: { systemCharacteristics: { props: p } } }) as unknown as StoredArtifact<SystemSecurityPlan>;
    expect(findSspByCorrelationKey([record(props)], 'isms')).toBeDefined();
    expect(findSspByCorrelationKey([record([{ name: 'bootstrap-source', value: 'isms' }])], 'isms')).toBeUndefined();
  });

  it('groups is written namespaced; an un-namespaced groups prop is ignored and kept', () => {
    const ssp = { metadata: { props: [{ name: 'groups', value: 'theirs' }] } } as SystemSecurityPlan;
    expect(getSspGroupIds(ssp)).toEqual([]);
    setSspGroupIds(ssp, ['g-1', 'g-2']);
    expect(ssp.metadata.props).toEqual([
      { name: 'groups', value: 'theirs' },
      { name: 'groups', value: 'g-1, g-2', ns: TALOS_NS },
    ]);
    expect(getSspGroupIds(ssp)).toEqual(['g-1', 'g-2']);
  });
});

describe('"Apply to…" propagation copies the native status (ADR-0037 as amended by ADR-0044)', () => {
  const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
  });

  async function targetWith(status?: ByComponent['implementationStatus']) {
    const { record } = parseOscalUpload<SystemSecurityPlan>(JSON.stringify(sspJson));
    const ssp = record.artifact;
    const sc = importComponentFromDefinition('cd-1', source);
    ssp.systemImplementation.components = [sc];
    ssp.controlImplementation.implementedRequirements[0]!.byComponents = [
      { uuid: 'bc-t', componentUuid: sc.uuid, description: 'old', ...(status ? { implementationStatus: status } : {}) },
    ];
    const stored = await repo().create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
    return { stored, sourceComponent: importComponentFromDefinition('cd-1', source), controlId: 'IA-5' };
  }

  it('copies state and remarks', async () => {
    const { stored, sourceComponent, controlId } = await targetWith();
    await propagateByComponentField(sourceComponent, controlId, { state: 'implemented', remarks: 'Done.' }, 'new', [stored]);
    const after = (await repo().get(stored.uuid))!.artifact.controlImplementation.implementedRequirements[0]!.byComponents![0]!;
    expect(after.implementationStatus).toEqual({ state: 'implemented', remarks: 'Done.' });
    expect(after.props ?? []).toEqual([]);
  });

  it('clears the target status when the source has none', async () => {
    const { stored, sourceComponent, controlId } = await targetWith({ state: 'planned' });
    await propagateByComponentField(sourceComponent, controlId, undefined, 'new', [stored]);
    const after = (await repo().get(stored.uuid))!.artifact.controlImplementation.implementedRequirements[0]!.byComponents![0]!;
    expect(after).not.toHaveProperty('implementationStatus');
  });
});

describe('export document (ADR-0040 compliance)', () => {
  it('validates against the NIST 1.2.3 SSP schema and keeps implementation-status and ns on the wire', async () => {
    const { record } = parseOscalUpload<SystemSecurityPlan>(JSON.stringify(sspJson));
    const ssp = record.artifact;
    const sc = importComponentFromDefinition('cd-1', source);
    ssp.systemImplementation.components.push(sc);
    ssp.controlImplementation.implementedRequirements[0]!.byComponents!.push(
      setImplementationStatusRemarks(
        setImplementationStatus({ uuid: globalThis.crypto.randomUUID(), componentUuid: sc.uuid, description: 'x' }, 'partial'),
        'Half done.',
      ),
    );
    ssp.systemCharacteristics.props = withBootstrapSource(undefined, 'isms');
    setSspGroupIds(ssp, [globalThis.crypto.randomUUID()]);

    const doc = buildExportDocument('systemSecurityPlan', ssp);
    const loaded = await loadSchemaValidator('systemSecurityPlan');
    const ok = loaded!.validate(doc);
    expect(loaded!.validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- walking the untyped wire document
    const wire = doc['system-security-plan'] as Record<string, any>;
    const wireBc = wire['control-implementation']['implemented-requirements'][0]['by-components'][1];
    expect(wireBc['implementation-status']).toEqual({ state: 'partial', remarks: 'Half done.' });
    expect(wire['metadata'].props[0].ns).toBe(TALOS_NS);
    expect(wire['system-implementation'].components[1].props[0].ns).toBe(TALOS_NS);
  });
});
