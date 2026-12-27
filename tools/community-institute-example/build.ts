/**
 * Builds the shipped Community Institute Auckland example documents (ADR-0063 §3) from `content.ts`: profiles, SSPs, and
 * for the assessed systems plan, results and POA&M — with the app's own generators, so they are what
 * TALOS itself would write. Reads the golden BSI excerpts (offline). Deterministic: uuids come from a
 * seeded generator, dates are relative to REFERENCE_DATE (the app moves them to the day of loading).
 * Run: `node tools/gen-community-institute-example.mjs`.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildExportDocument } from '@/models/exportDocument';
import { parseOscalUpload } from '@/data/fileIo';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import { generateAssessmentPlan } from '@/data/assessmentPlanGeneration';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { controlFacts } from '@/data/poamOrder';
import { createPoam, newPoam } from '@/data/poamGeneration';
import { addRisks, approveRisk, measuresDone, submitRisk } from '@/data/riskRegister';
import { proposedMethod } from '@/features/risks/proposedMethod';
import { withApproval } from '@/models/managementApproval';
import { methodDigest, withMethod } from '@/models/riskMethod';
import { needByGoal, parseProcessData } from '@/models/businessProcess';
import { resolveTexts } from '@/shared/locales';
import processesJson from '@/data/examples/community-institute-processes.json';
import de from '@/locales/de.json';
import { GOALS } from '@/models/businessProcess';
import { MANAGEMENT, RISK_OWNER } from '@/models/signed';
import { withPoamRow } from '@/data/poamRows';
import { controlOfItem } from '@/data/poamState';
import { analyse, approve, classify } from '@/data/riskApproval';
import { applyDefaultCreator } from '@/data/defaultCreator';
import { libraryRawUrl } from '@/config';
import { getLibraryManifest } from '@/data/libraryManifest';
import { createBlankProfile } from '@/features/profiles/blank';
import { createBlankSsp } from '@/features/ssps/blank';
import { createThisSystemComponent } from '@/features/ssps/thisSystem';
import { withComponentFromDefinition } from '@/features/ssps/componentImport';
import { buildAssetInventoryItem } from '@/features/bootstrap/planBuilders';
import { bsiGroups, groupsOf, joinPlannedGroups, type PlannedGroup } from '@/features/bootstrap/groupPlans';
import { buildCategoryIndex } from '@/data/targetObjectHierarchy';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import type { SspGroup } from '@/models/sspGroup';
import { ISMS_CORRELATION_KEY, assetCorrelationKey, withBootstrapSource } from '@/features/bootstrap/bootstrapProvenance';
import { applyInclusion, type Profile } from '@/models/profile';
import { ensureArtifactResource } from '@/models/backMatter';
import { withDocumentKeywords } from '@/models/documentProps';
import { uuidSystemId, type SystemSecurityPlan } from '@/models/ssp';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Control } from '@/models/control';
import type { Metadata, OscalArtifact, OscalArtifactType, Party } from '@/models/oscalBase';
import type { Asset, AssetType } from '@/models/asset';
import { assignInProfile, assignInSsp, withOwner } from '@/features/bootstrap/assignResponsibilities';
import { planResponsibilities, type Choices, type ResponsibilityPlan } from '@/features/bootstrap/responsibilities';
import { changePlace } from '@/data/responsiblePlaces';
import { changeResponsible } from '@/models/responsible';
import { personToParty, type Directory, type Person } from '@/models/people';
import { peopleParamsOf, practiceTitles, responsibilityRows } from '@/models/peopleParams';
import { attributeValues } from '@/models/controlAttributes';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { ASSESSOR, withRole } from '@/models/roles';
import { PEOPLE, PROCESS_RISKS, ROLES, SYSTEMS, type RiskContent, type SystemContent } from './content';

export const REFERENCE_DATE = '2026-12-21';
const CATALOG_PATH = 'control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json';
const PASSWORD_PATH = 'implementation_layer/Passwortrichtlinie/Passwortrichtlinie-component_definition.json';
/** The system that stands for the whole institution. */
const ISMS_KEY = 'isms';
const texts = resolveTexts(de);
const processData = parseProcessData(JSON.stringify(processesJson));
const RUN = 'Internes Audit Community Institute Auckland';
const CREATOR = { name: 'Community Institute Auckland, Informationssicherheit', email: 'isb@community-institute.example', uuid: '' };
const LICENSE_NOTE =
  'Beispieldaten für TALOS. Die Texte der Anforderungen stammen aus dem Grundschutz++ des BSI (© Bundesamt für Sicherheit in der Informationstechnik, CC-BY-SA-4.0).';

const json = (path: string) => readFileSync(path, 'utf-8');
const daysFrom = (days: number): string => {
  const d = new Date(`${REFERENCE_DATE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const at = (days: number, time = '09:00:00') => `${daysFrom(days)}T${time}Z`;

/** RFC 4122 v4-shaped uuids, the same on every run. */
function seedUuids(seed: string): void {
  let n = 0;
  const next = () => {
    const h = createHash('sha256').update(`${seed}:${n++}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: next, configurable: true });
}

function record<T extends OscalArtifact>(type: OscalArtifactType, artifact: T): StoredArtifact<T> {
  return { uuid: artifact.uuid, type, origin: 'user', createdAt: at(0), updatedAt: at(0), artifact };
}

const labelOf = (c: Control) => c.props?.find((p) => p.name === 'label')?.value;

export interface BuiltExample {
  referenceDate: string;
  groups: SspGroup[];
  people: Directory;
  documents: unknown[];
}

export async function buildExampleDocuments(): Promise<BuiltExample> {
  const original = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
  try {
    return await build();
  } finally {
    if (original) Object.defineProperty(globalThis.crypto, 'randomUUID', original);
    else delete (globalThis.crypto as { randomUUID?: unknown }).randomUUID; // back to the prototype's
  }
}

async function build(): Promise<BuiltExample> {
  const catalog = parseOscalUpload<Catalog>(json('tests/data/bsi/grundschutz-plusplus-community-institute-excerpt.json')).record;
  const policy = parseOscalUpload<ComponentDefinition>(json('tests/data/bsi/passwortrichtlinie-component_definition.json')).record;
  policy.identity = { libraryPath: PASSWORD_PATH };
  const { assets, assetTypes } = JSON.parse(json('src/data/examples/community-institute-asset-workspace.json')) as { assets: Asset[]; assetTypes: AssetType[] };
  const catalogTitle = catalog.artifact.metadata.title.replace(' (Auszug)', '');

  // The groups a BSI-style run of the bootstrap assistant makes for these assets (ADR-0087).
  const categories = buildCategoryIndex(parseTargetObjectCategoriesCsv(json('tests/data/bsi/target_object_categories.csv')));
  const groupPath = (assetId: string | undefined): PlannedGroup[] => {
    const type = assetTypes.find((t) => t.uuid === assets.find((a) => a.assetId === assetId)?.assetType);
    const category = categories.get(type?.targetObjectCategoryUuid ?? '');
    return type && category ? bsiGroups(type, category, categories) : [];
  };
  const groups = await groupsOf(SYSTEMS.map((s) => groupPath(s.assetId)));

  const controls = new Map<string, Control>();
  const walk = (node: { groups?: object[]; controls?: Control[] }): void => {
    for (const c of node.controls ?? []) controls.set(labelOf(c)!, c);
    for (const g of (node.groups ?? []) as (typeof node)[]) walk(g);
  };
  walk(catalog.artifact);
  const control = (label: string): Control => {
    const c = controls.get(label);
    if (!c) throw new Error(`Control ${label} is not in the golden excerpt.`);
    return c;
  };

  const metadata = (m: Metadata, title: string, days: number, remarks: string): Metadata => ({ ...m, title, version: 'autosemver-1.0.0', lastModified: at(days), remarks });

  seedUuids('talos-community-institute-example:people');
  const people: Directory = {
    roles: ROLES.filter(([id]) => id !== 'information-system-security-officer').map(([id, title]) => ({ id, title })),
    people: PEOPLE.map(([name, address, roleIds]) => ({ uuid: globalThis.crypto.randomUUID(), name, email: `${address}@community-institute.example`, roleIds })),
  };
  const person = (name: string): Person => {
    const found = people.people.find((p) => p.name === name);
    if (!found) throw new Error(`${name} is not in the list of people.`);
    return found;
  };
  const TITLES = new Map([...ROLES, [MANAGEMENT, 'Institutionsleitung'], [RISK_OWNER, 'Risikoverantwortung'], [ASSESSOR, 'Interne Revision']] as [string, string][]);
  const role = (id: string) => ({ id, title: TITLES.get(id)! });

  /** As the bootstrap assistant would write it, so that a later run finds its own entries (ADR-0099). */
  function responsibilitiesOf(s: SystemContent): ResponsibilityPlan {
    const chosen = new Map(s.responsibilities);
    const asked = s.controls.map(([label]) => control(label)).filter((c) => peopleParamsOf(c).length > 0);
    const choices: Choices = { roles: Object.fromEntries(asked.map((c) => [peopleParamsOf(c)[0]!.paramIds[0]!, chosen.get(labelOf(c)!) ?? []])), levels: {} };
    return planResponsibilities(responsibilityRows(asked, practiceTitles([catalog.artifact])), choices, (id) => role(id).title);
  }

  function profileFor(s: SystemContent): Profile {
    const p = applyDefaultCreator(createBlankProfile(), CREATOR);
    p.metadata = metadata(p.metadata, `Anforderungen: ${s.title} (Community Institute Auckland)`, -150, `Ausgewählte Anforderungen aus dem Grundschutz++ für das Sicherheitskonzept „${s.title}“. ${LICENSE_NOTE}`);
    p.metadata.props = withDocumentKeywords(undefined, ['Community Institute Auckland']);
    const resource = {
      uuid: globalThis.crypto.randomUUID(),
      title: catalogTitle,
      documentIds: catalog.artifact.metadata.documentIds,
      rlinks: [{ href: libraryRawUrl(CATALOG_PATH), mediaType: 'application/oscal.catalog+json' }],
    };
    p.backMatter = { resources: [resource] };
    const imp = { href: `#${resource.uuid}` };
    applyInclusion(imp, { mode: 'byId', ids: s.controls.map(([label]) => control(label).id) });
    p.imports = [imp];
    // The values Community Institute Auckland sets for the controls' open parameters.
    const setParameters = s.controls.flatMap(([label, , , , , value]) => {
      const param = control(label).params?.[0];
      if (value && !param) throw new Error(`Control ${label} has no parameter.`);
      return value ? [{ paramId: param!.id, values: [value] }] : [];
    });
    if (setParameters.length > 0) p.modify = { setParameters };
    assignInProfile(p, responsibilitiesOf(s));
    return p;
  }

  function sspFor(s: SystemContent, profile: Profile): Promise<SystemSecurityPlan> {
    let ssp = applyDefaultCreator(createBlankSsp(), CREATOR);
    const orgUuid = globalThis.crypto.randomUUID();
    ssp.metadata = metadata(ssp.metadata, s.title, -45, `${s.remarks} ${LICENSE_NOTE}`);
    ssp.metadata.props = withDocumentKeywords(undefined, ['Community Institute Auckland']);
    ssp.metadata.roles = [...(ssp.metadata.roles ?? []), ...ROLES.slice(0, 6).map(([id, title]) => ({ id, title }))];
    ssp.metadata.parties = [
      ...(ssp.metadata.parties ?? []),
      { uuid: orgUuid, type: 'organization', name: 'Community Institute Auckland', emailAddresses: ['info@community-institute.example'] },
    ];
    ssp.importProfile = { href: `#${ensureArtifactResource(ssp, profile.uuid, profile.metadata.title)}` };

    const asset = assets.find((a) => a.assetId === s.assetId);
    if (s.assetId && !asset) throw new Error(`Asset ${s.assetId} is not in the example workspace.`);
    ssp.systemCharacteristics = {
      systemIds: [uuidSystemId(ssp.uuid)],
      systemName: s.title,
      systemNameShort: s.shortName,
      description: s.description,
      // Found again by a later bootstrap run, which then updates it instead of adding a second one.
      props: withBootstrapSource(undefined, asset ? assetCorrelationKey(asset.assetId) : ISMS_CORRELATION_KEY),
      ...(s.authorizedDaysAgo ? { dateAuthorized: daysFrom(-s.authorizedDaysAgo) } : {}),
      securitySensitivityLevel: s.sensitivity,
      systemInformation: {
        informationTypes: s.informationTypes.map(([title, description]) => ({ uuid: globalThis.crypto.randomUUID(), title, description })),
      },
      securityImpactLevel: {
        securityObjectiveConfidentiality: s.impact[0],
        securityObjectiveIntegrity: s.impact[1],
        securityObjectiveAvailability: s.impact[2],
      },
      status: { state: 'operational' },
      authorizationBoundary: { description: s.boundary },
      remarks: s.remarks,
    };

    ssp.systemImplementation = {
      users: s.users.map(([title, shortName, description, role]) => ({ uuid: globalThis.crypto.randomUUID(), title, shortName, description, roleIds: [role] })),
      components: [{ ...createThisSystemComponent(), description: s.thisSystem }],
    };
    const componentUuids = new Map([['this-system', ssp.systemImplementation.components[0]!.uuid]]);
    for (const c of s.components) {
      if (c.fromPasswortrichtlinie) {
        const source = policy.artifact.components!.find((x) => x.title === c.fromPasswortrichtlinie);
        if (!source) throw new Error(`No component "${c.fromPasswortrichtlinie}" in the Passwortrichtlinie.`);
        ssp = withComponentFromDefinition(ssp, policy, source);
      } else {
        ssp.systemImplementation.components.push({
          uuid: globalThis.crypto.randomUUID(),
          type: c.type!,
          title: c.title!,
          description: c.description!,
          status: { state: 'operational' },
        });
      }
      const added = ssp.systemImplementation.components.at(-1)!;
      if (c.role) added.responsibleRoles = [{ roleId: c.role }];
      componentUuids.set(c.key, added.uuid);
    }
    if (asset) {
      ssp.systemImplementation.inventoryItems = [
        {
          ...buildAssetInventoryItem(asset, assetTypes.find((t) => t.uuid === asset.assetType)),
          implementedComponents: [...componentUuids.values()].map((componentUuid) => ({ componentUuid })),
        },
      ];
    }

    ssp.controlImplementation = {
      description: `Umsetzung der ausgewählten Anforderungen des Grundschutz++ für „${s.title}“.`,
      implementedRequirements: s.controls.map(([label, component, state, description, remarks]) => {
        const componentUuid = componentUuids.get(component);
        if (!componentUuid) throw new Error(`${s.key} ${label}: unknown component ${component}.`);
        const roleId = s.components.find((c) => c.key === component)?.role;
        return {
          uuid: globalThis.crypto.randomUUID(),
          controlId: control(label).id,
          byComponents: [
            {
              componentUuid,
              uuid: globalThis.crypto.randomUUID(),
              description,
              implementationStatus: { state, ...(remarks ? { remarks } : {}) },
              ...(roleId ? { responsibleRoles: [{ roleId }] } : {}),
            },
          ],
        };
      }),
    };
    ssp = assignInSsp(ssp, responsibilitiesOf(s), undefined, new Set());
    const [ownerRole, ownerName] = s.owner;
    const owner = personToParty(person(ownerName));
    ssp = changePlace('systemSecurityPlan', ssp, { kind: 'system' }, (state) =>
      changeResponsible(changeResponsible(state, role(ownerRole), [owner], 'parties'), role('authorizing-official'), [personToParty(person('Jonas Berg'))], 'parties'),
    );
    return withOwner(ssp, asset?.responsible, people);
  }

  /** The risk owner classifies and submits, the management approves (ADR-0103). */
  function withRiskDecided(poam: PlanOfActionAndMilestones, risk: RiskContent): PlanOfActionAndMilestones {
    const { id } = control(risk.control);
    const key = poam.poamItems.find((item) => controlOfItem(item) === id)!.uuid!;
    const [owner, management] = [person('Nora Feldkamp'), person('Jonas Berg')].map(personToParty) as [Party, Party];
    const named = { ...poam, metadata: [RISK_OWNER, MANAGEMENT].reduce((m, r) => withRole(m, role(r)), poam.metadata) };
    // The action has its day from the content.
    const due = poam.risks!.find((r) => r.uuid === poam.poamItems.find((item) => item.uuid === key)!.relatedRisks![0]!.riskUuid)!.deadline!.slice(0, 10);
    const known = classify(named, [key], { kind: risk.kind === 'not-yet' ? 'temporary' : 'permanent', reason: risk.reason, due, day: daysFrom(-6) });
    if (risk.kind === 'never') {
      const { residual: [residualLikelihood, residualImpact], description, inPlace, likelihood, impact, impactReason, treatment, measures } = risk;
      const goals = GOALS.filter((g) => attributeValues(control(risk.control), g).some((v) => v !== '0'));
      return analyse(known, key, { description, inPlace, likelihood, impact, impactReason, treatment, measures, residualLikelihood, residualImpact, goals, due: '', by: owner, threats: attributeValues(control(risk.control), 'threats'), day: daysFrom(-5) });
    }
    if (!risk.approved) return known;
    return approve(known, [key], { by: management, until: '', note: 'Beschluss der Geschäftsführung', href: '', day: daysFrom(-3), controlOf: () => control(risk.control) });
  }

  /** What TALOS proposes in German, approved two months ago (ADR-0114 §1, §2). */
  function withMethodApproved(ssp: SystemSecurityPlan): SystemSecurityPlan {
    const method = proposedMethod((key) => texts[key]!);
    return withApproval(withMethod(ssp, method), 'risk-method', { by: personToParty(person('Jonas Berg')), day: daysFrom(-60), note: 'Beschluss der Geschäftsführung', href: '', digest: methodDigest(method) });
  }

  /** The risks of the processes, each brought to its stage as a user would (ADR-0114). */
  function riskRegisterOf(ssp: SystemSecurityPlan): PlanOfActionAndMilestones {
    const processes = new Map(processData.processes.map((p) => [p.id, p]));
    const ownerOf = (name: string): Party => {
      const known = people.people.find((p) => p.name === name);
      return known ? personToParty(known) : { uuid: globalThis.crypto.randomUUID(), type: 'organization', name };
    };
    const owners = new Map([...new Set(PROCESS_RISKS.map((r) => r.owner))].map((name) => [name, ownerOf(name)]));
    const [management, owner] = [role(MANAGEMENT), role(RISK_OWNER)];
    let poam = newPoam({ title: `Maßnahmenplan — ${ssp.metadata.title}`, sspUuid: ssp.uuid, sspTitle: ssp.metadata.title, creator: CREATOR }, (p) => {
      p.metadata = withRole(withRole(p.metadata, owner), management);
      Object.assign(p, addRisks(p, PROCESS_RISKS.map((r) => {
        const process = processes.get(r.process)!;
        return { title: r.title, subject: { kind: 'process', id: process.uuid, name: `${process.id} ${process.name}` }, threats: [r.threat], goals: r.goals, description: r.description, inPlace: r.inPlace, owner: owners.get(r.owner)! };
      }), 0));
    });
    const keys = poam.poamItems.map((item) => item.uuid!);
    PROCESS_RISKS.forEach((r, i) => {
      if (r.stage === 'found') return;
      const [key, [likelihood, impact], [residualLikelihood, residualImpact]] = [keys[i]!, r.rating!, r.residual!];
      const input = {
        title: r.title, by: owners.get(r.owner)!, description: r.description, threats: [r.threat], goals: r.goals, inPlace: r.inPlace, likelihood, impact, impactReason: r.impactReason!,
        treatment: r.treatment!, measures: r.measures!, due: daysFrom(r.due!), residualLikelihood, residualImpact, ...(r.priority ? { priority: r.priority } : {}),
      };
      poam = submitRisk(poam, key, input, { day: daysFrom(r.stage === 'submitted' ? -4 : -40), need: needByGoal((g) => processes.get(r.process)!.needs[g]?.need) });
      if (r.stage === 'submitted') return;
      poam = approveRisk(poam, key, { by: personToParty(person('Jonas Berg')), until: daysFrom(325), note: 'Beschluss der Geschäftsführung', href: '', day: daysFrom(-35), acceptable: 'medium' });
      if (r.stage === 'done') poam = measuresDone(poam, key, { proof: 'Protokoll der letzten Übung', href: '', day: daysFrom(-18) });
    });
    poam.metadata = metadata(poam.metadata, poam.metadata.title, -4, 'Risiken der Geschäftsprozesse und ihre Maßnahmen.');
    return poam;
  }

  const documents: unknown[] = [];
  const add = (type: OscalArtifactType, artifact: OscalArtifact) => documents.push(buildExportDocument(type, artifact));

  for (const s of SYSTEMS) {
    seedUuids(`talos-community-institute-example:${s.key}`);
    const profile = profileFor(s);
    const ssp = await sspFor(s, profile);
    const path = groupPath(s.assetId);
    if (path.length > 0) joinPlannedGroups(ssp, path.map(({ key }) => groups.get(key)!.uuid));
    add('profile', profile);
    const isms = s.key === ISMS_KEY;
    add('systemSecurityPlan', isms ? withMethodApproved(ssp) : ssp);
    if (isms) add('planOfActionAndMilestones', riskRegisterOf(ssp));
    if (!s.assessment) continue;
    const { findings, previous, poam: poamContent, risks = [] } = s.assessment;

    const profileRecord = record('profile', profile);
    const sspRecord = record('systemSecurityPlan', ssp);
    const { plan, skipped } = generateAssessmentPlan({
      ssp: sspRecord,
      index: buildWorkspaceIndex([catalog], [profileRecord]),
      catalogs: [catalog],
      profiles: [profileRecord],
      filters: {},
      keyword: RUN,
      title: 'Prüfplan',
      creator: CREATOR,
    });
    if (skipped.length > 0) throw new Error(`${s.key}: controls skipped by the plan generator.`);
    const lastDay = Math.min(...findings.map((f) => f[2]));
    const firstDay = Math.max(...findings.map((f) => f[2]));
    plan.metadata = metadata(plan.metadata, plan.metadata.title, -firstDay - 14, `Prüfplan des internen Audits für „${s.title}“. ${LICENSE_NOTE}`);
    add('assessmentPlan', plan);

    const recordAll = (list: typeof findings) => {
      const blank = createAssessmentResults({ plan: record('assessmentPlan', plan), title: `Ergebnisse — ${s.title}`, creator: CREATOR, start: at(-Math.max(...list.map((f) => f[2])), '08:00:00') });
      let ar = changePlace('assessmentResults', blank, { kind: 'assessment' }, (st) => changeResponsible(st, role(ASSESSOR), [personToParty(person('Ines Okoye'))], 'parties'));
      for (const [label, state, daysAgo, evidence, evidenceHref] of list) {
        ar = withResultRow(ar, control(label).id, { state, evidence, evidenceHref: evidenceHref ?? '', date: daysFrom(-daysAgo), title: `${label} ${control(label).title}` });
      }
      const result = ar.results[0]!;
      result.end = at(-Math.min(...list.map((f) => f[2])), '16:00:00');
      return ar;
    };
    const results = recordAll(findings);
    results.metadata = metadata(results.metadata, results.metadata.title, -lastDay, `Ergebnisse des internen Audits für „${s.title}“. Der zweite Eintrag enthält das vorherige Audit. ${LICENSE_NOTE}`);
    results.results[0]!.description = `Internes Audit durch die Informationssicherheit: Einsicht in Dokumente, Gespräche und technische Stichproben. Anforderungen ohne Ergebnis folgen im nächsten Termin.`;
    const before = recordAll(previous).results[0]!;
    results.results.push({ ...before, title: `Vorheriges Audit — ${s.title}`, description: 'Ergebnisse des vorherigen internen Audits, zum Vergleich übernommen.' });
    add('assessmentResults', results);

    let { poam } = createPoam({
      results: record('assessmentResults', results),
      sspUuid: ssp.uuid,
      sspTitle: ssp.metadata.title,
      title: `Maßnahmenplan — ${ssp.metadata.title}`,
      factsOf: (id) => {
        const c = [...controls.values()].find((x) => x.id === id);
        return c && controlFacts(c);
      },
      creator: CREATOR,
    });
    for (const [label, status, due, ownerRole, owner, remediation] of poamContent) {
      const id = control(label).id;
      poam = withPoamRow(poam, id, { status, due: daysFrom(due), owner, ownerRole, ownerRoleTitle: role(ownerRole).title, ...(owner ? { ownerParty: personToParty(person(owner)) } : {}) });
      const item = poam.poamItems.find((i) => i.title.startsWith(`${label} `));
      const risk = poam.risks!.find((r) => r.uuid === item?.relatedRisks?.[0]?.riskUuid);
      if (!risk) throw new Error(`${s.key} ${label}: no POA&M item for it.`);
      risk.remediations![0]!.title = `Maßnahme: ${control(label).title}`;
      risk.remediations![0]!.description = remediation;
      risk.remediations![0]!.tasks![0]!.title = remediation;
    }
    for (const risk of risks) poam = withRiskDecided(poam, risk);
    if (poam.poamItems.length !== poamContent.length) throw new Error(`${s.key}: POA&M content does not cover every failed control.`);
    poam.metadata = metadata(poam.metadata, poam.metadata.title, -7, `Maßnahmen zu den nicht erfüllten Anforderungen aus dem internen Audit für „${s.title}“.`);
    add('planOfActionAndMilestones', poam);
  }
  if (!getLibraryManifest().entries.some((e) => e.path === CATALOG_PATH)) throw new Error('The catalog is not in the library index.');
  return { referenceDate: REFERENCE_DATE, groups: [...groups.values()], people, documents };
}
