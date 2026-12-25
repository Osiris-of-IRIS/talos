/**
 * POA&M from assessment results (ADR-0059; ticket #11c). Pure.
 *
 * One item per not-satisfied finding. The POA&M copies the finding and its observation and adds one risk (status `open`, due date =
 * `deadline`); the risk's planned remediation has one task whose responsible role names the owner. The TALOS prop `assessed-control`
 * ties item, risk, finding and observation to the control. `import-ssp` names the SSP (results → plan → SSP), a back-matter resource
 * the results. Its rows and edits: `poamRows.ts`; the order of work: `poamOrder.ts`.
 * Decision IDs: ADR-0059, ADR-0058, ADR-0040, ADR-0045, ADR-0044.
 */
import { latestFindings } from './latestFindings';
import type { StoredArtifact } from './db';
import type { AssessmentResults, Finding, Observation } from '@/models/assessmentResults';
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

export interface CreatePoamParams {
  results: StoredArtifact<AssessmentResults>;
  /** The SSP the results' plan assesses, if known (`import-ssp`). */
  sspUuid?: string;
  sspTitle?: string;
  title: string;
  factsOf: (controlId: string) => ControlFacts | undefined;
  creator?: CreatorSettings;
  /** Version strategy of the new document (ADR-0072; default timestamp). */
  versioning?: VersionStrategy;
}

const tag = (controlId: string) => withTalosProp(undefined, TALOS_PROP.assessedControl, controlId);

export function createPoam(params: CreatePoamParams): {
  poam: PlanOfActionAndMilestones;
  empty: boolean;
} {
  const ar = params.results.artifact;
  const failed = [...latestFindings([ar]).values()].filter(
    (f) => f.finding.target.status.state === 'not-satisfied',
  );
  const uuid = globalThis.crypto.randomUUID();
  const now = nowTimestamp();
  const keywords = getDocumentKeywords(ar.metadata.props);

  const entries = failed.map(({ controlId, finding, observations }) => {
    const key = controlId ?? finding.target.targetId;
    const facts = params.factsOf(key);
    return { key, effort: facts?.effort, requires: facts?.requires ?? [], finding, observations };
  });
  const { order } = orderPoamEntries(entries);
  const byKey = new Map(entries.map((e) => [e.key, e]));

  const copiedFindings: Finding[] = [];
  const copiedObservations: Observation[] = [];
  const risks: Risk[] = [];
  const items: PoamItem[] = [];
  for (const key of order) {
    const { finding, observations: obs } = byKey.get(key)!;
    const f = structuredClone(finding);
    copiedFindings.push(f);
    copiedObservations.push(...structuredClone(obs));
    const risk: Risk = {
      uuid: globalThis.crypto.randomUUID(),
      title: f.title,
      description: f.description,
      statement: f.description,
      props: tag(key),
      status: 'open',
      remediations: [
        {
          uuid: globalThis.crypto.randomUUID(),
          lifecycle: 'planned',
          title: `Remediation: ${f.title}`,
          description: '',
          tasks: [
            {
              uuid: globalThis.crypto.randomUUID(),
              type: 'action',
              title: `Remediate: ${f.title}`,
            },
          ],
        },
      ],
      ...(obs.length ? { relatedObservations: obs.map((o) => ({ observationUuid: o.uuid })) } : {}),
    };
    risks.push(risk);
    items.push({
      uuid: globalThis.crypto.randomUUID(),
      title: f.title,
      description: f.description,
      props: tag(key),
      relatedFindings: [{ findingUuid: f.uuid }],
      ...(obs.length ? { relatedObservations: obs.map((o) => ({ observationUuid: o.uuid })) } : {}),
      relatedRisks: [{ riskUuid: risk.uuid }],
    });
  }

  let poam: PlanOfActionAndMilestones = {
    uuid,
    metadata: {
      title: params.title,
      version: initialVersion(params.versioning ?? 'timestamp', now),
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: now,
      documentIds: [newDocumentId()],
      roles: [
        { id: CREATOR_ROLE_ID, title: 'Creator' },
        { id: OWNER_ROLE_ID, title: 'POA&M item owner' },
      ],
      ...(keywords.length > 0 ? { props: withDocumentKeywords(undefined, keywords) } : {}),
    },
    ...(copiedObservations.length ? { observations: copiedObservations } : {}),
    ...(risks.length ? { risks } : {}),
    ...(copiedFindings.length ? { findings: copiedFindings } : {}),
    poamItems: items,
  };
  if (params.sspUuid)
    poam.importSsp = {
      href: `#${ensureArtifactResource(poam, params.sspUuid, params.sspTitle ?? '')}`,
    };
  const resultsResource = ensureArtifactResource(poam, params.results.uuid, ar.metadata.title);
  poam.metadata.links = [{ href: `#${resultsResource}`, rel: 'source', text: ar.metadata.title }];
  if (params.creator) poam = applyDefaultCreator(poam, params.creator);
  return { poam, empty: items.length === 0 };
}

/** The results document a POA&M was made from (metadata link `rel=source`), if it is among `results`. */
export function poamResults(
  poam: PlanOfActionAndMilestones,
  results: readonly StoredArtifact<AssessmentResults>[],
): StoredArtifact<AssessmentResults> | undefined {
  const href = poam.metadata.links?.find((l) => l.rel === 'source')?.href;
  return findReferencedById({ href, backMatter: poam.backMatter }, results);
}
