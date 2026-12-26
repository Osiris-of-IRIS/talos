/**
 * Default `this-system` component in new SSPs (PO decision 2026-12-05; ADR-0023 amendment, setting
 * from ADR-0041, default on): seeded by the SSP editor and by bootstrap when the setting is on, not
 * when it is off; never added to an existing SSP or twice; marked in the editor; the seeded
 * component and a by-component referencing it stay schema-valid (ADR-0040).
 * Decision IDs: ADR-0001, ADR-0023, ADR-0040, ADR-0041.
 * Covers TEST-THISSYS-01.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadUserSettings, updateUserSettings } from '@/data/userSettingsStore';
import { parseOscalUpload } from '@/data/fileIo';
import { buildExportDocument } from '@/models/exportDocument';
import { loadSchemaValidator } from '@/models/schemaValidator';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { buildOverallSystemCharacteristics, buildControlImplementation } from '@/features/bootstrap/planBuilders';
import { ISMS_CORRELATION_KEY } from '@/features/bootstrap/bootstrapProvenance';
import {
  THIS_SYSTEM_COMPONENT_TYPE,
  createThisSystemComponent,
  withThisSystemComponent,
} from '@/features/ssps/thisSystem';
import { createBlankSsp } from '@/features/ssps/blank';
import type { SystemSecurityPlan } from '@/models/ssp';
import sspJson from '../data/ssp-minimal.json';

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ssps/new" element={<SspEditorPage />} />
        <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        <Route path="/ssps/:uuid" element={<div data-testid="detail-landed" />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function createInEditor(title: string, expectThisSystem: boolean): Promise<SystemSecurityPlan> {
  const user = userEvent.setup();
  renderAt('/ssps/new');
  await screen.findByTestId('ssp-editor');
  // Components are on the System implementation tab (ADR-0047).
  await user.click(screen.getByTestId('tab-implementation'));
  // The defaults are applied once the settings are read (at once when already loaded).
  if (expectThisSystem) await screen.findByTestId('si-component-this-system');
  else await new Promise((r) => setTimeout(r, 50));
  await user.click(screen.getByTestId('tab-metadata'));
  await user.type(screen.getByTestId('md-title'), title);
  await user.click(screen.getByTestId('save-ssp'));
  await waitFor(() => expect(screen.getByTestId('detail-landed')).toBeInTheDocument());
  return (await sspRepo().getAll()).find((r) => r.artifact.metadata.title === title)!.artifact;
}

describe('pure helpers', () => {
  it('withThisSystemComponent adds one this-system component first and is idempotent', () => {
    const once = withThisSystemComponent(createBlankSsp());
    expect(once.systemImplementation.components.map((c) => c.type)).toEqual([THIS_SYSTEM_COMPONENT_TYPE]);
    expect(withThisSystemComponent(once)).toBe(once);
  });

  it('the seeded component and a by-component referencing it validate against the NIST 1.2.3 SSP schema', async () => {
    const { record } = parseOscalUpload<SystemSecurityPlan>(JSON.stringify(sspJson));
    const ssp = record.artifact;
    const thisSystem = createThisSystemComponent();
    ssp.systemImplementation.components.unshift(thisSystem);
    ssp.controlImplementation.implementedRequirements[0]!.byComponents!.push({
      componentUuid: thisSystem.uuid,
      uuid: globalThis.crypto.randomUUID(),
      description: 'Enforced system-wide.',
      implementationStatus: { state: 'implemented' },
    });
    const loaded = await loadSchemaValidator('systemSecurityPlan');
    const ok = loaded!.validate(buildExportDocument('systemSecurityPlan', ssp));
    expect(loaded!.validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });
});

describe('SSP editor', () => {
  it('setting on (default): a new SSP has the this-system component, marked in the editor', async () => {
    renderAt('/ssps/new?tab=implementation');
    expect(await screen.findByTestId('si-component-this-system')).toHaveTextContent('seeded by TALOS');
  });

  it('setting on: the saved SSP contains exactly one this-system component', async () => {
    const ssp = await createInEditor('With this-system', true);
    expect(ssp.systemImplementation.components.filter((c) => c.type === 'this-system')).toHaveLength(1);
  });

  it('setting off: a new SSP has no this-system component', async () => {
    await updateUserSettings((s) => ({ ...s, ssp: { seedThisSystemComponent: false } }));
    const ssp = await createInEditor('Without this-system', false);
    expect(ssp.systemImplementation.components).toEqual([]);
    expect(screen.queryByTestId('si-component-this-system')).not.toBeInTheDocument();
  });

  it('with the settings already loaded, a new SSP is seeded synchronously (no unseeded first render)', async () => {
    await loadUserSettings();
    renderAt('/ssps/new?tab=implementation');
    expect(screen.getByTestId('si-component-this-system')).toBeInTheDocument();
  });

  it('editing an existing SSP never adds one', async () => {
    const blank = createBlankSsp();
    blank.metadata.title = 'Existing';
    await sspRepo().create({ uuid: blank.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: blank });
    renderAt(`/ssps/${blank.uuid}/edit?tab=implementation`);
    await screen.findByTestId('ssp-editor');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('si-component-this-system')).not.toBeInTheDocument();
  });
});

describe('bootstrap', () => {
  const plan = () => ({
    correlationKey: ISMS_CORRELATION_KEY,
    systemCharacteristics: buildOverallSystemCharacteristics('ISMS', ISMS_CORRELATION_KEY),
    controlImplementation: buildControlImplementation('ISMS', [{ id: 'A.1', title: 'x' }]),
  });

  it('setting on: a created SSP gets this-system; a re-run does not add a second one', async () => {
    await applyBootstrapPlans([plan()]);
    await applyBootstrapPlans([plan()]);
    const [ssp] = await sspRepo().getAll();
    expect(ssp!.artifact.systemImplementation.components.map((c) => c.type)).toEqual(['this-system']);
  });

  it('setting off: no this-system component', async () => {
    await updateUserSettings((s) => ({ ...s, ssp: { seedThisSystemComponent: false } }));
    await applyBootstrapPlans([plan()]);
    const [ssp] = await sspRepo().getAll();
    expect(ssp!.artifact.systemImplementation.components).toEqual([]);
  });
});
