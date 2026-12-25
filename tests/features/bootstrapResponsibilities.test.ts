/**
 * Responsibilities a bootstrap run assigns (ADR-0099 §2–§5): parameter in the profile and responsible role in the SSP together, for
 * BSI and for NIST, and re-runs that keep what somebody changed. Integration against fake IndexedDB.
 * Decision IDs: ADR-0001, ADR-0099, ADR-0053. Covers TEST-RESP-03.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import bsi from '../data/bsi/grundschutz-plusplus-people-excerpt.json';
import nist from '../data/nist-people-excerpt.json';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { savePeople } from '@/data/peopleStore';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { indexCatalogControls, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { sspRequirements } from '@/data/sspRequirements';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { parseOscalDocument } from '@/models/envelope';
import { getControlLabel } from '@/models/controlDisplay';
import { changeResponsible, peopleOf } from '@/models/responsible';
import { changePlace } from '@/data/responsiblePlaces';
import { personToParty } from '@/models/people';
import type { BootstrapSspPlan } from '@/features/bootstrap/planBuilders';
import { practiceTitles, responsibilityRows, type ResponsibilityRow } from '@/models/peopleParams';
import type { Asset, AssetType } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { generateNist } from '@/features/bootstrap/generateNist';
import { choicesFromProfiles, planResponsibilities, rolesOf, withResponsibilities, type Choices } from '@/features/bootstrap/responsibilities';
import { createBlankProfile } from '@/features/profiles/blank';

// adr_refs: ["ADR-0099", "ADR-0053", "ADR-0040"]
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const catalogOf = (json: unknown) => parseOscalDocument<Catalog>(json).artifact;
const controlsOf = (c: Catalog) => uniqueCatalogControlEntries(indexCatalogControls(c)).map(([, x]) => x);
const profiles = () => ArtifactRepository.forType<Profile>('profile');
const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

const DATA: TargetObjectCategory = { uuid: 'cat-data', title: 'Daten', typ: 'Daten' } as TargetObjectCategory;
const IT: TargetObjectCategory = { uuid: 'cat-it', title: 'IT-Systeme', typ: 'IT-Systeme' } as TargetObjectCategory;
const TYPES: AssetType[] = [
  { uuid: 'data', title: 'Daten', targetObjectCategoryUuid: DATA.uuid },
  { uuid: 'server', title: 'Server', targetObjectCategoryUuid: IT.uuid },
];
const asset = (assetId: string, assetType: string, responsible?: string): Asset => ({
  assetId, name: assetId, assetType, description: '', securitySensitivityLevel: 'normal', informationTypes: 'x', ...(responsible ? { responsible } : {}),
});
const TITLES: Record<string, string> = { it: 'Leitung IT', haus: 'Haustechnik', isb: 'ISB', gf: 'Geschäftsführung', 'asset-owner': 'Asset-Verantwortung' };
const titleOf = (id: string) => TITLES[id] ?? id;

const catalog = catalogOf(bsi);
const idOf = (label: string) => controlsOf(catalog).find((c) => getControlLabel(c) === label)!.id;
const paramOf = (label: string) => controlsOf(catalog).find((c) => getControlLabel(c) === label)!.params!.find((p) => /person|rolle/i.test(p.label ?? ''))!.id;
const rows: ResponsibilityRow[] = responsibilityRows(controlsOf(catalog), practiceTitles([catalog]));

async function runBsi(choices: Choices, assets = [asset('S1', 'server'), asset('D1', 'data')], mode: 'update' | 'recreate' = 'update', shown: Choices = choices) {
  const generated = generateBsi({ assets, assetTypes: TYPES, categoryRows: [DATA, IT], catalog, ismsSystemName: 'ISMS' });
  const { plans, profiles: planned } = withResponsibilities(generated, planResponsibilities(rows, choices, titleOf, shown), 'Verantwortung');
  return applyBootstrapPlans(plans, { profiles: planned, mode });
}
const CHOICES: Choices = {
  roles: { [paramOf('GC.9.1.1')]: ['isb'], [paramOf('GC.9.1.1.1')]: ['isb'], [paramOf('ASST.1.1.2')]: ['it'], [paramOf('BER.1.1.2')]: ['it'], [paramOf('BER.4.2')]: ['gf', 'it'], [paramOf('PERS.5.3')]: ['it', 'isb'] },
  levels: {},
};
const sspOf = async (name: string) => (await ssps().getAll()).find((s) => s.artifact.systemCharacteristics.systemName === name)!;
const requirement = (ssp: SystemSecurityPlan, label: string) => ssp.controlImplementation.implementedRequirements.find((r) => r.controlId === idOf(label))!;
const rolesAt = (ssp: SystemSecurityPlan, label: string) => requirement(ssp, label).responsibleRoles?.map((r) => r.roleId);
const valuesIn = (all: { artifact: Profile }[], label: string) => all.flatMap((p) => p.artifact.modify?.setParameters?.filter((s) => s.paramId === paramOf(label)).map((s) => s.values) ?? []);
const edit = async (name: string, change: (ssp: SystemSecurityPlan) => void) => {
  const { uuid, artifact } = await sspOf(name);
  const next = structuredClone(artifact);
  change(next);
  await ssps().update(uuid, next);
};

describe('what a practice passes on', () => {
  it('goes to its further responsibilities, unless they have their own, and not to people who are only named', () => {
    const asst = rows.find((r) => r.key === 'ASST')!;
    const ber = rows.find((r) => r.key === 'BER')!;
    expect(rolesOf(asst, asst.within[0]!, CHOICES)).toEqual({ ids: ['it'], inherited: true });
    expect(rolesOf(ber, ber.within.find((p) => getControlLabel(p.control) === 'BER.4.2')!, CHOICES)).toEqual({ ids: ['gf', 'it'], inherited: false });
    const geb = rows.find((r) => r.key === 'GEB')!;
    const choices = { roles: { [geb.lead!.paramIds[0]!]: ['haus'] }, levels: {} };
    expect(rolesOf(geb, geb.named[0]!, choices)).toEqual({ ids: [], inherited: false });
    expect(rolesOf(geb, geb.within[0]!, { ...choices, roles: { ...choices.roles, [geb.within[0]!.paramIds[0]!]: [] } })).toEqual({ ids: [], inherited: false });
  });
});

describe('BSI-style', () => {
  it('writes the values into the profiles and the roles into the SSPs', async () => {
    await runBsi(CHOICES);
    const all = await profiles().getAll();
    expect(valuesIn(all, 'ASST.1.1.2')).toEqual([['Leitung IT']]);
    expect(valuesIn(all, 'BER.4.2')).toEqual([['Geschäftsführung', 'Leitung IT']]);
    expect(valuesIn(all, 'ASST.2.3.1')).toEqual([['Leitung IT']]); // of the profile for IT-Systeme, from the practice
    expect(valuesIn(all, 'GEB.7.1')).toEqual([]);
    // GC.9.1.1 lists every role that was assigned.
    expect(valuesIn(all, 'GC.9.1.1')).toEqual([['ISB', 'Leitung IT', 'Geschäftsführung']]);

    const isms = (await sspOf('ISMS')).artifact;
    expect(rolesAt(isms, 'BER.4.2')).toEqual(['gf', 'it']);
    expect(rolesAt(isms, 'GC.9.1.1')).toEqual(['isb']);
    expect(rolesAt(isms, 'UMS.5.1')).toEqual(['isb']);
    expect(rolesAt((await sspOf('S1')).artifact, 'ASST.2.3.1')).toEqual(['it']);
    // Named, not responsible.
    expect(valuesIn(all, 'PERS.5.3')).toEqual([['Leitung IT', 'ISB']]);
    expect(rolesAt(isms, 'PERS.5.3')).toBeUndefined();
    // Nothing claims that the control is implemented.
    expect(isms.controlImplementation.implementedRequirements.every((r) => !r.byComponents)).toBe(true);
    // Profiles name roles, no people (PO).
    expect(all.every((p) => (p.artifact.metadata.parties ?? []).length === 0)).toBe(true);
    for (const record of [...all, ...(await ssps().getAll())]) expect((await checkRecordCompliance(record)).issues.filter((i) => i.source === 'schema')).toEqual([]);
  });

  it('reads them again for the next run', async () => {
    await runBsi(CHOICES);
    expect(choicesFromProfiles(rows, await profiles().getAll(), titleOf)).toEqual({ choices: CHOICES, titles: expect.objectContaining({ it: 'Leitung IT' }) });
    // What was left open stays open instead of following the practice.
    const open = { ...CHOICES, roles: { ...CHOICES.roles, [paramOf('BER.3.2')]: [] } };
    await runBsi(open);
    expect(choicesFromProfiles(rows, await profiles().getAll(), titleOf).choices).toEqual(open);
  });

  it('changes its own entries on a re-run and removes them, but keeps what somebody changed', async () => {
    await runBsi(CHOICES);
    await edit('ISMS', (ssp) => {
      requirement(ssp, 'BER.4.2').responsibleRoles = [{ roleId: 'own' }];
      delete requirement(ssp, 'BER.3.2').responsibleRoles;
      requirement(ssp, 'BER.7.7').remarks = 'typed';
    });
    const generated = (await profiles().getAll()).find((p) => p.artifact.modify?.setParameters?.some((s) => s.paramId === paramOf('BER.7.7')))!;
    const changed = structuredClone(generated.artifact);
    changed.modify!.setParameters!.find((s) => s.paramId === paramOf('BER.7.7'))!.values = ['Krypto-Team'];
    await profiles().update(generated.uuid, changed);

    const result = await runBsi({ ...CHOICES, roles: { ...CHOICES.roles, [paramOf('BER.1.1.2')]: ['haus'], [paramOf('ASST.1.1.2')]: [] } });
    const isms = (await sspOf('ISMS')).artifact;
    expect(rolesAt(isms, 'BER.1.1.2')).toEqual(['haus']);
    expect(rolesAt(isms, 'BER.4.2')).toEqual(['own']);
    expect(rolesAt(isms, 'BER.3.2')).toBeUndefined(); // taken out by hand
    expect(requirement(isms, 'BER.7.7').remarks).toBe('typed');
    expect(rolesAt(isms, 'ASST.1.1.2')).toBeUndefined();
    const all = await profiles().getAll();
    expect(valuesIn(all, 'BER.7.7')).toEqual([['Krypto-Team']]);
    expect(valuesIn(all, 'ASST.1.1.2')).toEqual([]);
    expect(result.keptResponsibilities).toBe(1);
  });

  it('starts from the SSPs where they follow a profile no run made, and takes nothing away that nobody was shown', async () => {
    await runBsi(CHOICES);
    // Such as the example, or an SSP that came without its profile.
    for (const p of await profiles().getAll()) await profiles().delete(p.uuid);
    expect(choicesFromProfiles(rows, [], titleOf, await ssps().getAll()).choices.roles).toMatchObject({ [paramOf('ASST.1.1.2')]: ['it'], [paramOf('BER.4.2')]: ['gf', 'it'] });
    await runBsi({ roles: {}, levels: {} });
    expect(rolesAt((await sspOf('ISMS')).artifact, 'BER.1.1.2')).toEqual(['it']);
  });

  it('takes away what the user cleared, also where only the SSPs had it', async () => {
    await runBsi(CHOICES);
    for (const p of await profiles().getAll()) await profiles().delete(p.uuid);
    await runBsi({ roles: {}, levels: {} }, undefined, 'update', CHOICES);
    const isms = (await sspOf('ISMS')).artifact;
    expect(isms.controlImplementation.implementedRequirements.every((r) => !r.responsibleRoles)).toBe(true);
  });

  it('keeps a control with values somebody typed', async () => {
    await runBsi(CHOICES);
    await edit('ISMS', (ssp) => (requirement(ssp, 'BER.4.2').setParameters = [{ paramId: 'x', values: ['typed'] }]));
    const smaller = structuredClone(catalog);
    for (const g of smaller.groups!) g.controls = g.controls!.filter((c) => getControlLabel(c) !== 'BER.4.2');
    const generated = generateBsi({ assets: [], assetTypes: TYPES, categoryRows: [DATA, IT], catalog: smaller, ismsSystemName: 'ISMS' });
    expect((await applyBootstrapPlans(generated.plans, { profiles: generated.profiles })).keptControls).toBe(1);
  });

  it('does not keep a control that left the baseline because of a role TALOS wrote', async () => {
    await runBsi(CHOICES);
    const smaller = structuredClone(catalog);
    for (const g of smaller.groups!) g.controls = g.controls!.filter((c) => getControlLabel(c) !== 'BER.4.2');
    const generated = generateBsi({ assets: [], assetTypes: TYPES, categoryRows: [DATA, IT], catalog: smaller, ismsSystemName: 'ISMS' });
    const result = await applyBootstrapPlans(generated.plans, { profiles: generated.profiles });
    expect(result.keptControls).toBe(0);
    expect(requirement((await sspOf('ISMS')).artifact, 'BER.4.2')).toBeUndefined();
  });
});

describe('the person responsible for an asset', () => {
  const ERIKA = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika Muster', email: 'erika@example.org', roleIds: [] };
  const owned = [asset('D1', 'data', 'erika@example.org'), asset('D2', 'data', 'Frau Unbekannt'), asset('D3', 'data')];
  const ownerOf = (ssp: SystemSecurityPlan) => {
    const [item] = ssp.systemImplementation.inventoryItems!;
    return (item!.responsibleParties ?? []).map((r) => [r.roleId, ...peopleOf({ metadata: ssp.metadata, list: item!.responsibleParties }, r).map((p) => p.name)]);
  };

  it('stands in the inventory, and answers for the data of the asset instead of the profile', async () => {
    await savePeople({ roles: [], people: [ERIKA] });
    await runBsi(CHOICES, owned);
    const [d1, d2, d3] = await Promise.all(['D1', 'D2', 'D3'].map(async (n) => (await sspOf(n)).artifact)) as [SystemSecurityPlan, SystemSecurityPlan, SystemSecurityPlan];
    expect(ownerOf(d1)).toEqual([['asset-owner', 'Erika Muster']]);
    expect(d1.metadata.parties!.map((p) => p.uuid)).toContain(ERIKA.uuid);
    expect(ownerOf(d2)).toEqual([['asset-owner', 'Frau Unbekannt']]);
    expect(ownerOf(d3)).toEqual([]);
    expect(valuesIn(await profiles().getAll(), 'ASST.2.1.1')).toEqual([]);
    const own = (ssp: SystemSecurityPlan) => requirement(ssp, 'ASST.2.1.1').setParameters;
    expect(own(d1)).toEqual([{ paramId: paramOf('ASST.2.1.1'), values: ['Erika Muster'] }]);
    expect(rolesAt(d1, 'ASST.2.1.1')).toEqual(['asset-owner']);
    expect(own(d3)).toEqual([{ paramId: paramOf('ASST.2.1.1'), values: ['Leitung IT'] }]);
    for (const record of await ssps().getAll()) expect((await checkRecordCompliance(record)).issues.filter((i) => i.source === 'schema' && /inventory|parties|responsible/.test(i.pointer))).toEqual([]);
  });

  it('follows the asset list on a re-run, and the former one leaves the document', async () => {
    await savePeople({ roles: [], people: [ERIKA] });
    await runBsi(CHOICES, owned);
    await runBsi(CHOICES, [asset('D1', 'data', 'Otto Neu'), owned[1]!, owned[2]!]);
    const d1 = (await sspOf('D1')).artifact;
    expect(ownerOf(d1)).toEqual([['asset-owner', 'Otto Neu']]);
    expect(d1.metadata.parties!.map((p) => p.name)).not.toContain('Erika Muster');
    expect(requirement(d1, 'ASST.2.1.1').setParameters![0]!.values).toEqual(['Otto Neu']);
  });

  it('stays as somebody changed it, and goes when it leaves the asset list', async () => {
    await savePeople({ roles: [], people: [ERIKA] });
    await runBsi(CHOICES, owned);
    const item = (await sspOf('D2')).artifact.systemImplementation.inventoryItems![0]!;
    const { uuid, artifact } = await sspOf('D2');
    await ssps().update(uuid, changePlace('systemSecurityPlan', artifact, { kind: 'asset', id: item.uuid }, (s) => changeResponsible(s, { id: 'asset-owner', title: 'Asset owner' }, [personToParty(ERIKA)], 'parties')));
    await runBsi(CHOICES, [asset('D1', 'data'), owned[1]!, owned[2]!]);
    expect(ownerOf((await sspOf('D2')).artifact)).toEqual([['asset-owner', 'Erika Muster']]);
    expect(ownerOf((await sspOf('D1')).artifact)).toEqual([]);
  });

  it('leaves no name behind when no asset of the category has somebody any more', async () => {
    await runBsi(CHOICES, [asset('D1', 'data', 'Otto Neu')]);
    await runBsi(CHOICES, [asset('D1', 'data')]);
    const d1 = (await sspOf('D1')).artifact;
    expect(requirement(d1, 'ASST.2.1.1')).not.toHaveProperty('setParameters');
    expect(rolesAt(d1, 'ASST.2.1.1')).toEqual(['it']);
    expect(valuesIn(await profiles().getAll(), 'ASST.2.1.1')).toEqual([['Leitung IT']]);
    expect(JSON.stringify(d1)).not.toContain('Otto Neu');
  });

  it('counts with a picked profile too', async () => {
    const plan = planResponsibilities(rows, CHOICES, titleOf);
    const picked = { correlationKey: 'asset:D1', baseline: { kind: 'profile' as const, profileUuid: 'p', title: 'P' }, owner: 'Otto Neu' } as BootstrapSspPlan;
    const { plans, profiles: planned } = withResponsibilities({ plans: [picked], profiles: [], warnings: [] }, plan, 'R');
    expect(planned[0]!.responsibilities!.assignments.map((a) => a.label)).not.toContain('ASST.2.1.1');
    expect(plans[0]!.responsibilities!.perAsset?.open).toBe(true);
  });

  it('is the same person in every document', async () => {
    await runBsi(CHOICES, [asset('D1', 'data', 'Otto Neu'), asset('S1', 'server', 'Otto Neu')]);
    const uuids = await Promise.all(['D1', 'S1'].map(async (n) => (await sspOf(n)).artifact.metadata.parties!.find((p) => p.name === 'Otto Neu')!.uuid));
    expect(uuids[0]).toBe(uuids[1]);
  });
});

describe('NIST-style', () => {
  const nistCatalog = catalogOf(nist);
  const nistRows = responsibilityRows(controlsOf(nistCatalog), practiceTitles([nistCatalog]));
  const ac = nistRows[0]!;
  const choices: Choices = { roles: { [ac.lead!.paramIds[0]!]: ['isb'], [ac.recipients!.paramIds[0]!]: ['it', 'gf'] }, levels: { [ac.level!.paramIds[0]!]: ['organization-level'] } };

  async function run(chosen: Choices, profileUuid?: string) {
    const [catalogs, stored] = await Promise.all([ArtifactRepository.forType<Catalog>('catalog').getAll(), profiles().getAll()]);
    const profile = stored.find((p) => (profileUuid ? p.uuid === profileUuid : p.artifact.metadata.title === 'Moderate'))!;
    const generated = generateNist({ assets: [asset('S1', 'server')], assetTypes: TYPES, categoryRows: [IT], profile, catalogs, profiles: stored });
    const { plans, profiles: planned } = withResponsibilities(generated, planResponsibilities(nistRows, chosen, titleOf), 'Responsibilities', stored);
    return applyBootstrapPlans(plans, { profiles: planned });
  }
  beforeEach(async () => {
    await ArtifactRepository.forType<Catalog>('catalog').create({ uuid: nistCatalog.uuid, type: 'catalog', origin: 'imported', artifact: nistCatalog });
    const profile = createBlankProfile();
    profile.metadata.title = 'Moderate';
    profile.backMatter = { resources: [{ uuid: '33333333-3333-4333-8333-333333333333', title: nistCatalog.metadata.title, documentIds: [{ identifier: nistCatalog.uuid }] }] };
    profile.imports = [{ href: '#33333333-3333-4333-8333-333333333333', includeAll: {} }];
    await profiles().create({ uuid: profile.uuid, type: 'profile', origin: 'user', artifact: profile });
  });

  it('puts the values into a profile of its own on top of the baseline', async () => {
    await run(choices);
    const all = await profiles().getAll();
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.artifact.metadata.title === 'Moderate')!.artifact.modify).toBeUndefined();
    const own = all.find((p) => p.artifact.metadata.title === 'Moderate — Responsibilities')!;
    expect(own.artifact.modify!.setParameters!.map((s) => [s.paramId, s.values])).toEqual([
      ['ac-01_odp.04', ['ISB']],
      ['ac-1_prm_1', ['Leitung IT', 'Geschäftsführung']],
      ['ac-01_odp.01', ['Leitung IT', 'Geschäftsführung']],
      ['ac-01_odp.02', ['Leitung IT', 'Geschäftsführung']],
      ['ac-01_odp.03', ['organization-level']],
    ]);
    // The SSP follows it, and still has every control of the baseline.
    const ssp = (await sspOf('S1')).artifact;
    const requirements = sspRequirements(await loadWorkspaceIndex(), ssp);
    expect(requirements.missing).toEqual([]);
    expect(requirements.resolve('ac-1').control!.params!.find((p) => p.id === 'ac-01_odp.04')!.values).toEqual(['ISB']);
    expect(ssp.controlImplementation.implementedRequirements.find((r) => r.controlId === 'ac-1')!.responsibleRoles!.map((r) => r.roleId)).toEqual(['isb']);
    expect(choicesFromProfiles(nistRows, all, titleOf).choices).toEqual(choices);
  });

  it('uses that profile again, also when it is the one picked', async () => {
    await run(choices);
    const own = (await profiles().getAll()).find((p) => p.artifact.metadata.title !== 'Moderate')!;
    await run({ ...choices, levels: {} }, own.uuid);
    await run({ ...choices, levels: {} });
    const all = await profiles().getAll();
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.uuid === own.uuid)!.artifact.modify!.setParameters!.map((s) => s.paramId)).not.toContain('ac-01_odp.03');
    expect((await ssps().getAll())).toHaveLength(1);
  });

  it('clears the profile it made before', async () => {
    await run(choices);
    await run({ roles: {}, levels: {} });
    const all = await profiles().getAll();
    expect(all).toHaveLength(2);
    expect(choicesFromProfiles(nistRows, all, titleOf, await ssps().getAll()).choices).toEqual({ roles: {}, levels: {} });
  });

  it('makes no profile when nothing is assigned', async () => {
    await run({ roles: {}, levels: {} });
    expect(await profiles().getAll()).toHaveLength(1);
  });
});
