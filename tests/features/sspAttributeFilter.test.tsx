/**
 * An SSP's controls filtered by BSI's attributes: together with the status, in the address, and with the controls against a threat
 * that the SSP does not have at all. In the fixture T.2, T.4 and T.5 are against G 0.18 or G 0.19; T.1 names no threat.
 * Decision IDs: ADR-0001, ADR-0097, ADR-0078, ADR-0035. Covers TEST-ATTR-04.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import fixture from '../data/catalog-bsi-attributes.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { buildCatalogIndex } from '@/data/catalogResolution';
import { controlsOutside } from '@/features/ssps/controlsOutside';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import { ToastProvider } from '@/shared/toast';
import { seed } from './assessmentFixtures';

// adr_refs: ["ADR-0097", "ADR-0078"]

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn(async () => ({ fromCache: false, rows: [] })) }));

const { uuid: catalogUuid, groups } = fixture.catalog;
const metadata = { title: 'BSI', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-24T10:00:00Z' };
const catalog = { uuid: catalogUuid, metadata, groups } as unknown as Catalog;
const record = (artifact: Catalog) => ({ uuid: artifact.uuid, type: 'catalog', origin: 'user', artifact }) as StoredArtifact<Catalog>;

describe('controlsOutside', () => {
  const alt = 'AAAAAAAA-0000-4000-8000-000000000001';
  const threat = { name: 'threats', value: 'G 0.1' };
  const controls = [
    { id: 'A', title: 'A', props: [threat, { name: 'alt-identifier', value: alt }] },
    { id: 'B', title: 'B', props: [threat, { name: 'sec_level', value: 'erhöht' }] },
    { id: 'C', title: 'C', props: [threat, { name: 'status', value: 'withdrawn' }] },
    { id: 'D', title: 'D' },
  ];
  const twice = buildCatalogIndex(['c1', 'c2'].map((uuid) => record({ uuid, metadata, controls } as unknown as Catalog)));
  const filter = (chosen: object, includeUnassigned = false) => ({ chosen, includeUnassigned });

  it('counts each control once and names every catalog that has one', () => {
    expect(controlsOutside(['X'], twice, filter({ threats: ['G 0.1'] }))).toEqual({ count: 2, catalogs: [{ uuid: 'c1', title: 'BSI' }, { uuid: 'c2', title: 'BSI' }] });
  });

  it('knows a control of the SSP by id and by alt-identifier', () => {
    expect(controlsOutside(['A'], twice, filter({ threats: ['G 0.1'] })).count).toBe(1);
    expect(controlsOutside([`_${alt.toLowerCase()}`, 'B'], twice, filter({ threats: ['G 0.1'] }))).toEqual({ count: 0, catalogs: [] });
  });

  it('respects the other attributes, and says nothing without a threat', () => {
    expect(controlsOutside([], twice, filter({ threats: ['G 0.1'], securityLevel: ['erhöht'] }, true)).count).toBe(1);
    expect(controlsOutside([], twice, filter({ securityLevel: ['erhöht'] })).count).toBe(0);
  });
});

describe('SSP page', () => {
  let ssp: SystemSecurityPlan;
  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    ssp = (await seed()).good;
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: catalogUuid, type: 'catalog', origin: 'user', artifact: catalog });
    // Implemented T.1 and T.2, planned T.3, and one nobody knows.
    const requirement = (controlId: string, state: string) => ({
      uuid: crypto.randomUUID(),
      controlId,
      byComponents: [{ uuid: crypto.randomUUID(), componentUuid: ssp.systemImplementation.components[0]!.uuid, description: 'x', implementationStatus: { state } }],
    });
    const implementedRequirements = [requirement('T.1', 'implemented'), requirement('T.2', 'implemented'), requirement('T.3', 'planned'), requirement('GONE', 'planned')];
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').update(ssp.uuid, { ...ssp, controlImplementation: { description: 'x', implementedRequirements } });
  });
  const Address = () => <output data-testid="address">{useLocation().search}</output>;
  const open = async (search = '') => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={[`/ssps/${ssp.uuid}?tab=control-implementation${search}`]}>
          <Address />
          <Routes><Route path="/ssps/:uuid" element={<SspDetailPage />} /></Routes>
        </MemoryRouter>
      </ToastProvider>,
    );
    await screen.findByTestId('attribute-filter');
  };
  const rows = () => screen.queryAllByTestId('ssp-requirement').length;
  const statuses = () => within(screen.getByTestId('ssp-status-filter')).getAllByRole('button').map((b) => b.textContent);

  it('an address with a threat narrows the controls; the numbers of the states follow', async () => {
    await open('&threats=G+0.18');
    await waitFor(() => expect(rows()).toBe(1));
    expect(statuses()).toEqual(['All 1', '✓ Implemented 1']);
    // T.1 names no threat, GONE is unknown.
    expect(screen.getByTestId('attribute-filter-unassigned')).toHaveTextContent('2');
  });

  it('status and attributes work together and stay in the address', async () => {
    const user = userEvent.setup();
    await open();
    expect(rows()).toBe(4);
    await user.click(screen.getByRole('checkbox', { name: /^Normal/ }));
    expect(rows()).toBe(3);
    await user.click(within(screen.getByTestId('ssp-status-filter')).getByRole('button', { name: /Planned/ }));
    expect(rows()).toBe(1);
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=control-implementation&securityLevel=normal-SdT&status=planned');
    await user.click(screen.getByTestId('attribute-filter-reset'));
    expect(screen.getByTestId('address')).toHaveTextContent(/^\?tab=control-implementation&status=planned$/);
  });

  it('says how many controls against the threat the SSP does not have, and leads to them', async () => {
    await open('&threats=G+0.18&threats=G+0.19');
    const outside = await screen.findByTestId('ssp-controls-outside');
    expect(outside).toHaveTextContent('2'); // T.4, T.5
    expect(within(outside).getByRole('link', { name: 'BSI' })).toHaveAttribute('href', `/catalogs/${catalogUuid}?tab=controls&threats=G+0.18&threats=G+0.19`);
  });

  it('says so when nothing fits, and nothing about other controls without a threat', async () => {
    await open('&threats=G+0.99');
    expect(await screen.findByTestId('tab-empty')).toHaveTextContent('No control matches this filter.');
    expect(screen.queryByTestId('ssp-controls-outside')).not.toBeInTheDocument();
  });
});
