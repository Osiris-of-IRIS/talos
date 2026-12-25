/**
 * The POA&M of a system: a new one from assessment results, and more items for it (ADR-0059, ADR-0101). Pure.
 *
 * One item per not-satisfied finding, or per gap known without an audit. The POA&M copies the finding and its observation and adds one risk (status `open`, due date =
 * `deadline`); the risk's planned remediation has one task whose responsible role names the owner. The TALOS prop `assessed-control`
 * ties item, risk, finding and observation to the control. `import-ssp` names the SSP (results → plan → SSP), a back-matter resource
 * the results. What to change after the next audit:
 * `poamUpkeep.ts`; its rows and edits: `poamRows.ts`; the order of work: `poamOrder.ts`.
 * Decision IDs: ADR-0059, ADR-0101, ADR-0058, ADR-0040, ADR-0045, ADR-0044.
 */
import { latestFindings, type DatedFinding } from './latestFindings';
import type { StoredArtifact } from './db';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones, PoamItem, Risk } from '@/models/poam';
import type { CreatorSettings } from '@/models/userSettings';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import { newDocumentId } from '@/models/artifactIdentity';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { ensureArtifactResource } from '@/models/backMatter';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';
import { applyDefaultCreator } from './defaultCreator';
import { initialVersion, type VersionStrategy } from '@/models/documentVersion';
import { nowTimestamp } from '@/models/timestamps';
import { orderPoamEntries, type ControlFacts } from './poamOrder';
import { OWNER_ROLE_ID } from './poamRows';
import { findReferencedById } from './referenceResolution';

const SOURCE = 'source';

/** What an action is made from: a finding, or a gap known without one (ADR-0101 §3). */
export interface ActionSource {
  controlId: string;
  title: string;
  description: string;
  found?: Pick<DatedFinding, 'finding' | 'observations'>;
}

const upsert = <T extends { uuid: string }>(list: T[] | undefined, entry: T): T[] =>
  list?.some((x) => x.uuid === entry.uuid) ? list.map((x) => (x.uuid === entry.uuid ? entry : x)) : [...(list ?? []), entry];

/** The POA&M keeps a copy of the finding and its observations, and the item points to them. Changes `poam`. */
export function linkFinding(poam: PlanOfActionAndMilestones, item: PoamItem, risk: Risk, { finding, observations }: NonNullable<ActionSource['found']>): void {
  poam.findings = upsert(poam.findings, structuredClone(finding));
  if (!item.relatedFindings?.some((f) => f.findingUuid === finding.uuid)) item.relatedFindings = [...(item.relatedFindings ?? []), { findingUuid: finding.uuid }];
  for (const observation of observations) {
    poam.observations = upsert(poam.observations, structuredClone(observation));
    for (const holder of [item, risk])
      if (!holder.relatedObservations?.some((o) => o.observationUuid === observation.uuid)) holder.relatedObservations = [...(holder.relatedObservations ?? []), { observationUuid: observation.uuid }];
  }
}

/** One item each, with an open risk and a planned remediation. Changes `poam`; returns the risks. */
export function addItems(poam: PlanOfActionAndMilestones, sources: readonly ActionSource[]): Risk[] {
  return sources.map(({ controlId, title, description, found }) => {
    const props = withTalosProp(undefined, TALOS_PROP.assessedControl, controlId);
    const risk: Risk = {
      uuid: globalThis.crypto.randomUUID(),
      title,
      description,
      statement: description,
      props,
      status: 'open',
      remediations: [
        {
          uuid: globalThis.crypto.randomUUID(),
          lifecycle: 'planned',
          title: `Remediation: ${title}`,
          description: '',
          tasks: [{ uuid: globalThis.crypto.randomUUID(), type: 'action', title: `Remediate: ${title}` }],
        },
      ],
    };
    const item: PoamItem = { uuid: globalThis.crypto.randomUUID(), title, description, props: structuredClone(props), relatedRisks: [{ riskUuid: risk.uuid }] };
    if (found) linkFinding(poam, item, risk, found);
    poam.risks = [...(poam.risks ?? []), risk];
    poam.poamItems.push(item);
    return risk;
  });
}

/** Names results the actions come from: a back-matter resource and a link `rel=source`. Changes `poam`. */
export function addSource(poam: PlanOfActionAndMilestones, uuid: string, title: string): void {
  const href = `#${ensureArtifactResource(poam, uuid, title)}`;
  if (poam.metadata.links?.some((l) => l.rel === SOURCE && l.href === href)) return;
  poam.metadata.links = [...(poam.metadata.links ?? []), { href, rel: SOURCE, text: title }];
}

export interface NewPoamParams {
  title: string;
  /** The SSP it is about, if known (`import-ssp`). */
  sspUuid?: string;
  sspTitle?: string;
  /** Results the first items are from. */
  sources?: readonly { uuid: string; title: string }[];
  keywords?: string[];
  creator?: CreatorSettings;
  /** Version strategy of the new document (ADR-0072; default timestamp). */
  versioning?: VersionStrategy;
}

/** `fill` adds the items: OSCAL allows no POA&M without one. */
export function newPoam({ title, sspUuid, sspTitle = '', sources = [], keywords = [], creator, versioning = 'timestamp' }: NewPoamParams, fill: (poam: PlanOfActionAndMilestones) => void): PlanOfActionAndMilestones {
  const now = nowTimestamp();
  const poam: PlanOfActionAndMilestones = {
    uuid: globalThis.crypto.randomUUID(),
    metadata: {
      title,
      version: initialVersion(versioning, now),
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: now,
      roles: [
        { id: CREATOR_ROLE_ID, title: 'Creator' },
        { id: OWNER_ROLE_ID, title: 'POA&M item owner' },
      ],
      ...(keywords.length > 0 ? { props: withDocumentKeywords(undefined, keywords) } : {}),
    },
    poamItems: [],
  };
  fill(poam);
  // After the items: the ids of the example documents depend on the order.
  poam.metadata.documentIds = [newDocumentId()];
  if (sspUuid) poam.importSsp = { href: `#${ensureArtifactResource(poam, sspUuid, sspTitle)}` };
  for (const source of sources) addSource(poam, source.uuid, source.title);
  return creator ? applyDefaultCreator(poam, creator) : poam;
}

export interface CreatePoamParams extends Omit<NewPoamParams, 'keywords' | 'sources'> {
  results: StoredArtifact<AssessmentResults>;
  factsOf: (controlId: string) => ControlFacts | undefined;
}

export function createPoam({ results, factsOf, ...params }: CreatePoamParams): { poam: PlanOfActionAndMilestones; empty: boolean } {
  const ar = results.artifact;
  const failed = [...latestFindings([ar]).values()].filter((f) => f.finding.target.status.state === 'not-satisfied');
  const sources = new Map(
    failed.map((found) => {
      const controlId = found.controlId ?? found.finding.target.targetId;
      return [controlId, { controlId, title: found.finding.title, description: found.finding.description, found }];
    }),
  );
  const { order } = orderPoamEntries([...sources.keys()].map((key) => ({ key, effort: factsOf(key)?.effort, requires: factsOf(key)?.requires ?? [] })));
  const poam = newPoam({ ...params, sources: [{ uuid: results.uuid, title: ar.metadata.title }], keywords: getDocumentKeywords(ar.metadata.props) }, (p) => addItems(p, order.map((key) => sources.get(key)!)));
  return { poam, empty: order.length === 0 };
}

/** The results documents a POA&M was made from, in the order they were added; those that are not among `results` are left out. */
export function poamResults(poam: PlanOfActionAndMilestones, results: readonly StoredArtifact<AssessmentResults>[]): StoredArtifact<AssessmentResults>[] {
  return (poam.metadata.links ?? []).filter((l) => l.rel === SOURCE).flatMap(({ href }) => findReferencedById({ href, backMatter: poam.backMatter }, results) ?? []);
}
