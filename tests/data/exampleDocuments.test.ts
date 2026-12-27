/**
 * The Community Institute Auckland example documents shipped with the app (ADR-0063 §3): six SSPs with their profiles, and
 * plan, results and POA&M for three of them. Every one is OSCAL-valid, every reference resolves, the
 * BSI Passwortrichtlinie is an open reference until imported, and each dashboard tile shows what the
 * content says. Numbers are counted by hand from tools/community-institute-example/content.ts.
 * Decision IDs: ADR-0001, ADR-0063, ADR-0040, ADR-0060, ADR-0054. Covers TEST-EXDOC-01.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalUpload, serializeArtifact } from '@/data/fileIo';
import { checkRecordCompliance } from '@/data/complianceCheck';
import { componentDefinitionReferences } from '@/data/componentSource';
import { componentStaleness, findMatchingRequirementDescription } from '@/features/ssps/componentImport';
import { resolveSspImportProfile } from '@/data/talosRules';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { computeControlCoverage } from '@/features/dashboard/controlCoverage';
import { computeRiskCoverage } from '@/features/dashboard/riskCoverage';
import { computeAssessmentState } from '@/features/dashboard/assessmentState';
import { resultsPlan } from '@/data/assessmentResultsGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { poamResults } from '@/data/poamGeneration';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import type { Catalog } from '@/models/catalog';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { riskCases } from '@/data/riskApproval';
import { riskOverview } from '@/data/riskOverview';
import { riskWorkspace } from '@/features/risks/riskData';
import { byOrder, parseProcessData } from '@/models/businessProcess';
import { approvalOf, approvalState } from '@/models/managementApproval';
import { methodDigest, methodOf } from '@/models/riskMethod';
import processesJson from '@/data/examples/community-institute-processes.json';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { getDocumentKeywords } from '@/models/documentProps';
import { loadPeople } from '@/data/peopleStore';
import { gapsOf, practicesOf, readDuties } from '@/data/responsibilityOverview';
import { indexCatalogControls } from '@/data/catalogResolution';
import { responsibilityRows } from '@/models/peopleParams';
import { bootstrapValues } from '@/features/bootstrap/assignResponsibilities';
import { getAllSspGroups } from '@/data/sspGroupRepository';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import { buildExampleDocuments } from '../../tools/community-institute-example/build';
import shipped from '@/data/examples/community-institute-documents.json';
import assetWorkspace from '@/data/examples/community-institute-asset-workspace.json';

const TODAY = '2030-03-31';
const all = <T,>(type: OscalArtifactType) => ArtifactRepository.forType<T>(type).getAll();
const read = (name: string) => readFileSync(join(__dirname, 'bsi', name), 'utf-8');

let ssps: StoredArtifact<SystemSecurityPlan>[];
let profiles: StoredArtifact<Profile>[];
let plans: StoredArtifact<AssessmentPlan>[];
let results: StoredArtifact<AssessmentResults>[];
const processData = { processes: byOrder(parseProcessData(JSON.stringify(processesJson)).processes) };
let poams: StoredArtifact<PlanOfActionAndMilestones>[];
const catalog = parseOscalUpload<Catalog>(read('grundschutz-plusplus-community-institute-excerpt.json')).record;
const ssp = (title: string) => ssps.find((s) => s.artifact.metadata.title === title)!;
const STAFF = 'Mitarbeitende (alle Standorte)';

beforeAll(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await storeExampleDocuments(await loadExampleDocuments(TODAY), 'merge');
  ssps = await all('systemSecurityPlan');
  profiles = await all('profile');
  plans = await all('assessmentPlan');
  results = await all('assessmentResults');
  poams = await all('planOfActionAndMilestones');
});

describe('content', () => {
  it('titles name kind and system, the run is only the tag (ADR-0063 §3)', () => {
    const titles = (list: StoredArtifact<OscalArtifact>[]) => list.map((r) => r.artifact.metadata.title).sort();
    const systems = ['Domänen-Controller', 'Finanzbuchhaltung', STAFF];
    expect(titles(plans)).toEqual(systems.map((s) => `Prüfplan — ${s}`));
    expect(titles(results)).toEqual(systems.map((s) => `Ergebnisse — ${s}`));
    for (const r of [...plans, ...results]) expect(getDocumentKeywords(r.artifact.metadata.props)).toContain('Internes Audit Community Institute Auckland');
  });

  it('is what the generator makes of the authored content (no drift)', async () => {
    expect(shipped).toEqual(JSON.parse(JSON.stringify(await buildExampleDocuments())));
  });

  it('holds six SSPs with a profile each, and plan, results and POA&M for three', () => {
    expect(ssps.map((s) => s.artifact.metadata.title).sort()).toEqual([
      'Domänen-Controller', 'Finanzbuchhaltung', 'ISMS', 'Internes Netz', STAFF, 'Serverraum Bad Godesberg',
    ]);
    expect([profiles, plans, results, poams].map((x) => x.length)).toEqual([6, 3, 3, 4]); // the fourth is the risk register of the ISMS (ADR-0115 §5)
  });

  it('is OSCAL-valid; TALOS only notes that the BSI catalog of the profiles is still to be imported', async () => {
    for (const record of [...profiles, ...ssps, ...plans, ...results, ...poams] as StoredArtifact[]) {
      const report = await checkRecordCompliance(record);
      expect(report, (record.artifact as { metadata: { title: string } }).metadata.title).toMatchObject({ status: 'compliant' });
      expect(report.issues.map((i) => [i.code, i.severity])).toEqual(record.type === 'profile' ? [['reference-library', 'warning']] : []);
    }
  });

  it('groups the SSPs as the bootstrap assistant would: top category, then asset type; the ISMS stands alone (ADR-0087)', async () => {
    const groups = new Map((await getAllSspGroups()).map((g) => [g.uuid, g]));
    const named = ssps.map((s) => [s.artifact.metadata.title, getSspGroupIds(s.artifact).map((id) => groups.get(id)!.title)]);
    expect(Object.fromEntries(named)).toEqual({
      ISMS: [],
      'Domänen-Controller': ['IT-Systeme', 'Server (Hostsystem)'],
      Finanzbuchhaltung: ['Anwendungen', 'Fachanwendung'],
      'Internes Netz': ['Netze', 'Internes Netz'],
      [STAFF]: ['Nutzende', 'Mitarbeitende'],
      'Serverraum Bad Godesberg': ['Standorte', 'Serverraum'],
    });
    expect(groups.size).toBe(10);
  });

  it('describes assets of the example workspace', () => {
    const ids = new Set(assetWorkspace.assets.map((a) => a.assetId));
    const used = ssps.flatMap((s) => s.artifact.systemImplementation.inventoryItems ?? []).map((i) => i.props!.find((p) => p.name === 'asset-id')!.value);
    expect(used.sort()).toEqual(['A008', 'N901', 'R002', 'S001', 'U001']);
    expect(used.every((id) => ids.has(id))).toBe(true);
  });

  it('exports and imports again unchanged', () => {
    for (const record of [...ssps, ...results] as StoredArtifact[]) {
      expect(parseOscalUpload(serializeArtifact(record)).record.artifact).toEqual(record.artifact);
    }
  });
});

describe('references', () => {
  it('profiles name the BSI catalog; every SSP control is one its profile selects', () => {
    const index = buildWorkspaceIndex([catalog], profiles);
    for (const s of ssps) {
      expect(resolveSspImportProfile(s.artifact.importProfile, s.artifact.backMatter, profiles).status).toBe('workspace');
      const stateOf = requirementStateResolver(index, s.artifact.importProfile.href, s.artifact.backMatter);
      for (const r of s.artifact.controlImplementation.implementedRequirements) expect(stateOf(r.controlId).state).toBe('required');
    }
  });

  it('results → plan → SSP and POA&M → results', () => {
    for (const ar of results) expect(resolvePlanSsp(resultsPlan(ar.artifact, plans)!.artifact, ssps)).toBeDefined();
    for (const p of poams) expect(poamResults(p.artifact, results)).toHaveLength(p.artifact.metadata.title.endsWith('ISMS') ? 0 : 1);
  });

  it('the Passwortrichtlinie is open until it is imported from the BSI library, then up to date', async () => {
    const staff = ssp(STAFF);
    const [open, ...more] = componentDefinitionReferences(staff.artifact, []);
    expect(more).toEqual([]);
    expect(open!.components).toHaveLength(4);
    expect(open!.resolution.status === 'library' && open!.resolution.entry.title).toBe('Passwortrichtlinie');
    expect(ssps.filter((s) => s !== staff).flatMap((s) => componentDefinitionReferences(s.artifact, []))).toEqual([]);

    const upload = parseOscalUpload<ComponentDefinition>(read('passwortrichtlinie-component_definition.json'));
    await importWithIdentity({ type: 'componentDefinition', artifact: upload.record.artifact, origin: 'user', source: 'library' });
    const cds = await all<ComponentDefinition>('componentDefinition');
    const [found] = componentDefinitionReferences(staff.artifact, cds);
    expect(found!.resolution.status).toBe('workspace');
    for (const c of found!.components) expect(componentStaleness(c, cds, staff.artifact.backMatter)).toBe('fresh');
    // Each by-component of a BSI component is for a control that component really covers.
    for (const r of staff.artifact.controlImplementation.implementedRequirements) {
      const c = found!.components.find((x) => x.uuid === r.byComponents![0]!.componentUuid);
      if (c) expect(findMatchingRequirementDescription(c, r.controlId, cds, staff.artifact.backMatter), r.controlId).toBeTruthy();
    }
  });
});

describe('responsibilities (ADR-0099, ADR-0100)', () => {
  const workspace = () => ({ records: [...ssps, ...plans, ...results, ...poams] as StoredArtifact<OscalArtifact>[], index: buildWorkspaceIndex([catalog], profiles) });

  it('brings people whom every document names by the same uuid, and no others', async () => {
    const people = new Map((await loadPeople()).people.map((p) => [p.uuid, p.name]));
    expect(people.size).toBe(9);
    const named = [...ssps, ...results, ...poams].flatMap((r) => (r.artifact.metadata.parties ?? []).filter((p) => p.type === 'person' && p.name !== 'Community Institute Auckland, Informationssicherheit'));
    expect(named.length).toBeGreaterThan(0);
    for (const p of named) expect(people.get(p.uuid)).toBe(p.name);
  });

  it('says who does the tasks of the practices, and shows what is open', async () => {
    const w = workspace();
    const duties = readDuties(w);
    const practices = Object.fromEntries(practicesOf(w, duties).map((p) => [p.key, [p.lead.map((d) => d.roleId), p.missing.length]]));
    expect(practices).toEqual({
      GC: [['information-system-security-officer'], 0], ASST: [['it-operations'], 0], PERS: [['hr'], 0], GEB: [['facility'], 0],
      BES: [['purchasing'], 0], TEST: [['it-operations'], 0], ARCH: [['it-operations'], 0], NOT: [['information-system-security-officer'], 0], DET: [['it-operations'], 0],
      KONF: [['it-operations'], 0], DEV: [['development'], 0],
      SENS: [['information-system-security-officer', 'hr'], 0], BER: [['it-operations'], 0], REA: [[], 1],
    });
    const gaps = gapsOf(w, duties, await loadPeople());
    expect(gaps.map((g) => [g.kind, g.document?.title ?? g.name])).toEqual([['responsibilities', 'ISMS'], ['role', 'Produktionsleitung']]);
  });

  it('is what the bootstrap assistant recognizes as its own', () => {
    const rows = responsibilityRows([...indexCatalogControls(catalog.artifact).values()].filter((c, i, all) => all.indexOf(c) === i), new Map());
    const isms = profiles.find((p) => p.artifact.metadata.title.includes('ISMS'))!;
    expect(bootstrapValues(isms.artifact).size).toBe(13);
    const berechtigung = rows.find((r) => r.key === 'BER')!.lead!.paramIds[0]!;
    expect(bootstrapValues(isms.artifact).get(berechtigung)).toEqual({ values: ['IT-Betrieb'], roleIds: ['it-operations'] });
  });
});

describe('management dashboard', () => {
  const required = (catalogs: StoredArtifact<Catalog>[]) => {
    const index = buildWorkspaceIndex(catalogs, profiles);
    return (s: StoredArtifact<SystemSecurityPlan>, id: string) =>
      !isNotRequired(requirementStateResolver(index, s.artifact.importProfile.href, s.artifact.backMatter)(id).state);
  };

  it.each([['with', [catalog]], ['without', []]])('Control Coverage and Assessment State, %s the catalog', (_n, catalogs) => {
    const isRequired = required(catalogs as StoredArtifact<Catalog>[]);
    const coverage = computeControlCoverage(ssps, (s, r) => isRequired(s, r.controlId));
    expect(coverage.workspaceTotals).toEqual({
      unspecified: 0, planned: 10, alternative: 3, partial: 21, implemented: 76, 'not-applicable': 3,
    });

    const state = computeAssessmentState({ ssps, isRequired, results, plans, poams, months: 12, today: TODAY });
    const row = (title: string) => {
      const { counts, poam } = state.bySsp.find((r) => r.title === title)!;
      return [counts.satisfied, counts['not-satisfied'], counts.outdated, counts.never, poam.open, poam.overdue];
    };
    expect(row('Domänen-Controller')).toEqual([8, 4, 3, 2, 4, 1]);
    expect(row('Finanzbuchhaltung')).toEqual([8, 3, 2, 3, 3, 1]);
    expect(row(STAFF)).toEqual([7, 5, 2, 3, 5, 1]);
    for (const [title, n, open] of [['ISMS', 32, 5], ['Internes Netz', 14, 0], ['Serverraum Bad Godesberg', 14, 0]] as const)
      expect(row(title)).toEqual([0, 0, 0, n, open, 0]);
  });

  it('has a method and a risk of a process in each stage; two processes with a high need have none (ADR-0115 §5)', () => {
    const { rows, method, missing } = riskWorkspace({ ssps, poams, index: null, processes: processData.processes, assets: [], types: [] }, TODAY);
    expect(rows.filter((r) => r.subject).map((r) => r.step).sort()).toEqual(['approved', 'decide', 'decide', 'rate', 'treat', 'treat']);
    expect(riskOverview(rows, method!.acceptable).above).toHaveLength(1);
    expect(missing.processes.filter((p) => p.risks === 0).map((p) => p.process.id)).toEqual(['GP-05', 'GP-03']);
    // Of the controls only those that are met later; what will never be met is a risk of its own.
    const { unmet } = riskWorkspace({ ssps, poams, index: buildWorkspaceIndex([catalog], profiles), processes: [], assets: [], types: [] }, TODAY);
    expect(unmet.map((u) => u.count)).toEqual([1]);
    const home = ssps.find((s) => methodOf(s.artifact))!;
    expect(approvalState(approvalOf(home.artifact, 'risk-method'), methodDigest(method!), TODAY)).toBe('valid');
  });

  it('shows each step of the risks: approved, waiting for the management, not classified (ADR-0103)', () => {
    const controlsById = new Map([...indexCatalogControls(catalog.artifact).values()].map((c) => [c.id, c]));
    const steps = Object.fromEntries(poams.map((p) => [p.artifact.metadata.title.split(' — ').at(-1)!, riskCases(p.artifact, { controlOf: (id) => controlsById.get(id), today: TODAY }).map((c) => `${c.kind ?? '-'} ${c.step}`).sort()]));
    expect(steps['Domänen-Controller']).toEqual(['- classify', '- classify', 'temporary approved', 'temporary decide']);
    expect(steps[STAFF]).toEqual(['- classify', '- classify', '- classify', '- classify', 'permanent decide']);
    expect(steps['Finanzbuchhaltung']).toEqual(['- classify', '- classify', '- classify']);
  });

  it('Risk Coverage: threats are addressed once the catalog is there, all unmapped before', () => {
    const threats = ['G 0.14', 'G 0.18', 'G 0.30', 'G 0.36'].map((id) => ({ id, title: id }) as never);
    expect(computeRiskCoverage(threats, [], ssps).bySsp.every((r) => r.counts.unmapped === 4)).toBe(true);
    const mapped = computeRiskCoverage(threats, [catalog], ssps);
    // Only what an SSP has to meet counts (ADR-0098 §5), so some of them have no control for some threats.
    expect(mapped.withoutThreats).toBe(0);
    expect(mapped.bySsp.some((r) => r.counts.partial > 0)).toBe(true);
    expect(mapped.bySsp.some((r) => r.counts.full + r.counts.baseline > 0)).toBe(true);
  });

  it('tells one story: a failed control is partial or planned, a passed one implemented or alternative', () => {
    for (const ar of results) {
      const s = resolvePlanSsp(resultsPlan(ar.artifact, plans)!.artifact, ssps)!;
      const statusOf = new Map(s.artifact.controlImplementation.implementedRequirements.map((r) => [r.controlId, r.byComponents![0]!.implementationStatus!.state]));
      for (const f of ar.artifact.results.flatMap((r) => r.findings ?? [])) {
        const status = statusOf.get(f.props!.find((p) => p.name === 'assessed-control')!.value);
        expect(f.target.status.state === 'satisfied' ? ['implemented', 'alternative'] : ['partial', 'planned'], f.title).toContain(status);
      }
    }
  });
});
