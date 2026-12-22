/**
 * Assessment-plan generation (ADR-0057, PO 2026-12-20): one plan per SSP; objectives and methods by
 * precedence profile (authored) → catalog → generated, copied into the plan's local definitions with
 * their source; scope filters (control source with or without nested profile imports, method,
 * objective, responsible role, BSI action word, component-definition) combine with AND, values
 * within one filter with OR; removed and withdrawn controls are left out; the run keyword is
 * written; the plan is schema-valid by construction (ADR-0040).
 * Covers TEST-AP-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  generateAssessmentPlan,
  type AssessmentScopeFilters,
} from '@/data/assessmentPlanGeneration';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import { resolveProfileControlOrigins } from '@/data/profileImportResolution';
import { checkArtifactCompliance, _resetComplianceForTests } from '@/data/complianceCheck';
import { getDocumentKeywords } from '@/models/documentProps';
import { generatedAssessmentParts, RMF_NS } from '@/models/assessmentObjectives';
import { TALOS_NS, TALOS_PROP } from '@/models/talosProps';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { storeReferenced } from './referencedDocument';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';

const AW =
  'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces/action_words.csv';
const CAT = '11111111-0000-4000-8000-000000000001';
const BASE = '22222222-0000-4000-8000-000000000001';
const TOP = '22222222-0000-4000-8000-000000000002';
const SSP = '33333333-0000-4000-8000-000000000001';
const CDEF = '44444444-0000-4000-8000-000000000001';

const ctl = (id: string, word: string, extra: Partial<Control> = {}): Control => ({
  id,
  title: id,
  parts: [
    {
      id: `${id}_stm`,
      name: 'statement',
      prose: `${id} MUSS etwas ${word}.`,
      props: [{ name: 'action_word', ns: AW, value: word }],
    },
  ],
  ...extra,
});

const catalogControls: Control[] = [
  // C1: the catalog has an authored objective + method
  ctl('C1', 'überprüfen', {
    parts: [
      {
        id: 'C1_stm',
        name: 'statement',
        prose: 'C1 MUSS etwas überprüfen.',
        props: [{ name: 'action_word', ns: AW, value: 'überprüfen' }],
      },
      { id: 'C1_obj', name: 'assessment-objective', prose: 'BSI objective C1' },
      {
        id: 'C1_asm',
        name: 'assessment-method',
        props: [{ name: 'method', ns: RMF_NS, value: 'INTERVIEW' }],
      },
    ],
  }),
  ctl('C2', 'aktivieren'), // software → TEST
  ctl('C3', 'analysieren'), // process-procedure → EXAMINE + INTERVIEW
  ctl('C4', 'überprüfen'), // removed later
  ctl('C5', 'dokumentieren', { props: [{ name: 'status', value: 'withdrawn' }] }),
];

const md = (title: string) => ({
  title,
  version: '1.0',
  oscalVersion: OSCAL_AUTHORING_VERSION,
  lastModified: '2026-12-20T10:00:00Z',
});
const rec = <T>(type: StoredArtifact['type'], uuid: string, artifact: T): StoredArtifact<T> =>
  ({ uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact }) as StoredArtifact<T>;

const catalog = rec<Catalog>('catalog', CAT, {
  uuid: CAT,
  metadata: md('Cat'),
  controls: catalogControls,
});
// BASE selects C1..C3 from the catalog and adds its own objective for C2 (profile beats catalog/generated);
// C3 gets bootstrap-style generated parts.
const base = rec<Profile>('profile', BASE, {
  uuid: BASE,
  metadata: md('Base'),
  imports: [{ href: `#r-${CAT}`, includeControls: [{ withIds: ['C1', 'C2', 'C3', 'C5'] }] }],
  modify: {
    alters: [
      {
        controlId: 'C2',
        adds: [
          {
            position: 'ending',
            parts: [{ id: 'C2_obj_org', name: 'assessment-objective', prose: 'Our objective C2' }],
          },
        ],
      },
      {
        controlId: 'C3',
        adds: [{ position: 'ending', parts: generatedAssessmentParts(catalogControls[2]!) }],
      },
    ],
  },
  backMatter: { resources: [{ uuid: `r-${CAT}`, documentIds: [{ identifier: CAT }] }] },
});
// TOP imports BASE (nested) and C4 directly from the catalog.
const top = rec<Profile>('profile', TOP, {
  uuid: TOP,
  metadata: md('Top'),
  imports: [
    { href: `#r-${BASE}`, includeAll: {} },
    { href: `#r-${CAT}`, includeControls: [{ withIds: ['C4'] }] },
  ],
  backMatter: {
    resources: [
      { uuid: `r-${BASE}`, documentIds: [{ identifier: BASE }] },
      { uuid: `r-${CAT}`, documentIds: [{ identifier: CAT }] },
    ],
  },
});

const req = (controlId: string, extra: object = {}) => ({
  uuid: crypto.randomUUID(),
  controlId,
  ...extra,
});
const ssp = rec<SystemSecurityPlan>('systemSecurityPlan', SSP, {
  uuid: SSP,
  metadata: { ...md('Webserver'), roles: [{ id: 'admin', title: 'Admin' }] },
  importProfile: { href: `#r-${TOP}` },
  systemCharacteristics: {
    systemIds: [{ id: SSP }],
    systemName: 'Webserver',
    description: 'x',
    systemInformation: { informationTypes: [{ title: 'Web', description: 'Web' }] },
    status: { state: 'operational' },
    authorizationBoundary: { description: 'x' },
  },
  systemImplementation: {
    components: [
      {
        uuid: 'aaaaaaaa-0000-4000-8000-0000000000c1',
        type: 'software',
        title: 'nginx',
        description: 'x',
        status: { state: 'operational' },
        props: [{ name: TALOS_PROP.sourceComponentDefinitionUuid, ns: TALOS_NS, value: CDEF }],
      },
    ],
    inventoryItems: [{ uuid: 'aaaaaaaa-0000-4000-8000-0000000000e1', description: 'Webserver' }],
  },
  controlImplementation: {
    description: 'x',
    implementedRequirements: [
      req('C1', { responsibleRoles: [{ roleId: 'admin' }] }),
      req('C2', {
        byComponents: [
          {
            componentUuid: 'aaaaaaaa-0000-4000-8000-0000000000c1',
            uuid: crypto.randomUUID(),
            description: 'x',
          },
        ],
      }),
      req('C3'),
      req('C4'),
      req('C5'),
      req('GONE'), // not in the baseline any more (complete baseline → removed)
    ],
  },
  backMatter: { resources: [{ uuid: `r-${TOP}`, documentIds: [{ identifier: TOP }] }] },
});

const index = buildWorkspaceIndex([catalog], [base, top]);
const generate = (filters: AssessmentScopeFilters = {}) =>
  generateAssessmentPlan({
    ssp,
    index,
    filters,
    keyword: 'Audit 2026-Q1',
    title: 'Audit 2026-Q1',
    profiles: [base, top],
    catalogs: [catalog],
  });
const rowOf = (r: ReturnType<typeof generate>, id: string) =>
  r.rows.find((x) => x.controlId === id);

beforeEach(() => _resetComplianceForTests());

describe('assessment-plan generation (TEST-AP-02)', () => {
  it('takes objectives by precedence: profile → catalog → generated, and leaves out removed and withdrawn controls', () => {
    const r = generate();
    expect(r.rows.map((x) => x.controlId)).toEqual(['C1', 'C2', 'C3', 'C4']);
    expect(rowOf(r, 'C1')).toMatchObject({
      source: 'catalog',
      objective: 'BSI objective C1',
      methods: ['INTERVIEW'],
    });
    // the profile's own objective wins; it names no method, so the action word's method is used
    expect(rowOf(r, 'C2')).toMatchObject({
      source: 'profile',
      objective: 'Our objective C2',
      methods: ['TEST'],
    });
    expect(rowOf(r, 'C3')).toMatchObject({
      source: 'generated',
      objective: 'C3 MUSS etwas analysieren.',
      methods: ['EXAMINE', 'INTERVIEW'],
    });
    expect(rowOf(r, 'C4')).toMatchObject({ source: 'generated', methods: ['EXAMINE'] });
    expect(r.skipped.map((s) => `${s.controlId}:${s.reason}`).sort()).toEqual([
      'C5:withdrawn',
      'GONE:removed',
    ]);
  });

  it('writes one local objective per control with its source, the reviewed controls, subjects and the keyword', () => {
    const { plan } = generate();
    expect(plan.importSsp.href).toMatch(/^#/);
    const resource = plan.backMatter!.resources!.find((x) => `#${x.uuid}` === plan.importSsp.href)!;
    expect(resource.documentIds![0]!.identifier).toBe(SSP);
    expect(
      plan.reviewedControls.controlSelections[0]!.includeControls!.map((c) => c.controlId),
    ).toEqual(['C1', 'C2', 'C3', 'C4']);
    const objs = plan.localDefinitions!.objectivesAndMethods!;
    expect(objs.map((o) => o.props!.find((p) => p.name === 'objective-source')!.value)).toEqual([
      'catalog',
      'profile',
      'generated',
      'generated',
    ]);
    expect(getDocumentKeywords(plan.metadata.props)).toEqual(['Audit 2026-Q1']);
    expect(plan.metadata.title).toBe('Audit 2026-Q1 — Webserver');
    expect(plan.assessmentSubjects!.map((s) => s.type)).toEqual(['component', 'inventory-item']);
  });

  it('is schema-valid by construction (ADR-0040)', async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    await storeReferenced('systemSecurityPlan', SSP);
    const report = await checkArtifactCompliance('assessmentPlan', generate().plan);
    expect(report.issues.filter((i) => i.severity !== 'warning')).toEqual([]);
    expect(report.status).toBe('compliant');
  });

  it('filters: AND across filters, OR within one', () => {
    const ids = (f: AssessmentScopeFilters) => generate(f).rows.map((x) => x.controlId);
    expect(ids({ actionWords: ['überprüfen'] })).toEqual(['C1', 'C4']);
    expect(ids({ actionWords: ['überprüfen', 'aktivieren'] })).toEqual(['C1', 'C2', 'C4']);
    expect(ids({ methods: ['INTERVIEW'] })).toEqual(['C1', 'C3']);
    expect(ids({ objectiveIds: ['C1_obj'] })).toEqual(['C1']);
    expect(ids({ roleIds: ['admin'] })).toEqual(['C1']);
    expect(ids({ componentDefinitionUuids: [CDEF] })).toEqual(['C2']);
    expect(ids({ actionWords: ['überprüfen'], methods: ['INTERVIEW'] })).toEqual(['C1']);
  });

  it('control source: a profile with or without the controls it inherits from nested profile imports', () => {
    const origins = resolveProfileControlOrigins(top.artifact, [catalog], [base, top]);
    expect(origins.get('C4')).toBe('direct');
    expect(origins.get('C1')).toBe('nested');
    const ids = (f: AssessmentScopeFilters) => generate(f).rows.map((x) => x.controlId);
    expect(ids({ controlSource: { uuid: TOP, includeNested: true } })).toEqual([
      'C1',
      'C2',
      'C3',
      'C4',
    ]);
    expect(ids({ controlSource: { uuid: TOP, includeNested: false } })).toEqual(['C4']);
    expect(ids({ controlSource: { uuid: BASE, includeNested: true } })).toEqual(['C1', 'C2', 'C3']);
    expect(ids({ controlSource: { uuid: CAT, includeNested: true } })).toEqual([
      'C1',
      'C2',
      'C3',
      'C4',
    ]);
  });

  it('reports an SSP with no control in scope instead of writing an invalid plan', () => {
    const r = generate({ actionWords: ['verschlüsseln'] });
    expect(r.rows).toEqual([]);
    expect(r.empty).toBe(true);
  });
});
