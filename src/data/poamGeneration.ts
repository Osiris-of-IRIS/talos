/**
 * POA&M from assessment results, and its rows (ADR-0059; ticket #11c; PO Q4 2026-12-20). Pure.
 *
 * One POA&M per assessment-results document: one item per not-satisfied finding. The POA&M copies the
 * finding and its observation and adds one risk (status `open`, due date = `deadline`); the risk's
 * planned remediation has one task whose responsible role names the owner: any role (ADR-0099), or
 * `poam-item-owner` for a person alone, a party in the metadata. The TALOS prop `assessed-control` ties item, risk, finding and observation to the
 * control. `import-ssp` names the SSP (results → plan → SSP), a back-matter resource the results.
 *
 * Order (PO Q4): a control that another item's control *requires* (BSI `links rel=required`) comes
 * first; otherwise by BSI effort 0 ("not rated, always mandatory"), then 1–5, then no effort; then
 * the results' order. "related" links are only shown. Kahn's algorithm, O(n log n + edges).
 * Decision IDs: ADR-0059, ADR-0058, ADR-0040, ADR-0045, ADR-0044.
 */
import type { Party } from '@/models/oscalBase';
import { changeResponsible, peopleOf, withoutUnusedParties } from '@/models/responsible';
import { latestFindings } from './latestFindings';
import type { StoredArtifact } from './db';
import type { AssessmentResults, Finding, Observation } from '@/models/assessmentResults';
import type { Control } from '@/models/control';
import type { PlanOfActionAndMilestones, PoamItem, RemediationTask, Risk, RiskStatus } from '@/models/poam';
import type { CreatorSettings } from '@/models/userSettings';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import { newDocumentId } from '@/models/artifactIdentity';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { ensureArtifactResource } from '@/models/backMatter';
import { attributeValues } from '@/models/controlAttributes';
import { TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import { applyDefaultCreator } from './defaultCreator';
import { initialVersion, type VersionStrategy } from '@/models/documentVersion';
import { nowTimestamp } from '@/models/timestamps';
import { linkedControlIds, requiredIds } from './prerequisites';
import { findReferencedById } from './referenceResolution';

export const OWNER_ROLE_ID = 'poam-item-owner';

/** What the order needs to know about a control (from the catalog, `controlFacts`). */
export interface ControlFacts {
  /** BSI effort level 0–5, undefined when the control has none. */
  effort?: number;
  /** Control ids this control requires (BSI `links rel=required`). */
  requires: string[];
  /** Control ids it is related to (`rel=related`), shown only. */
  related: string[];
}

export function controlFacts(control: Control): ControlFacts {
  const [effortText] = attributeValues(control, 'effort');
  const effort = effortText !== undefined && /^[0-5]$/.test(effortText) ? Number(effortText) : undefined;
  return { effort, requires: requiredIds(control), related: linkedControlIds(control, 'related') };
}

/** Effort rank: 0 first, then 1–5, no effort last (PO Q4). */
const rank = (effort: number | undefined) => (effort === undefined ? 6 : effort);

export function orderPoamEntries(
  entries: readonly { key: string; effort?: number; requires: string[] }[],
): { order: string[]; cyclic: string[] } {
  const keys = new Set(entries.map((e) => e.key));
  const position = new Map(entries.map((e, i) => [e.key, i]));
  const pending = new Map(
    entries.map((e) => [e.key, new Set(e.requires.filter((r) => keys.has(r) && r !== e.key))]),
  );
  const dependants = new Map<string, string[]>();
  for (const [key, reqs] of pending)
    for (const r of reqs) dependants.set(r, [...(dependants.get(r) ?? []), key]);
  const byPriority = (a: (typeof entries)[number], b: (typeof entries)[number]) =>
    rank(a.effort) - rank(b.effort) || position.get(a.key)! - position.get(b.key)!;
  const entryOf = new Map(entries.map((e) => [e.key, e]));
  const order: string[] = [];
  const ready = entries.filter((e) => pending.get(e.key)!.size === 0);
  while (ready.length > 0) {
    ready.sort(byPriority);
    const next = ready.shift()!;
    order.push(next.key);
    for (const d of dependants.get(next.key) ?? []) {
      const reqs = pending.get(d)!;
      reqs.delete(next.key);
      if (reqs.size === 0) ready.push(entryOf.get(d)!);
    }
  }
  const cyclic = entries.filter((e) => !order.includes(e.key)).map((e) => e.key);
  order.push(
    ...[...cyclic]
      .map((k) => entryOf.get(k)!)
      .sort(byPriority)
      .map((e) => e.key),
  );
  return { order, cyclic: [...cyclic].sort() };
}

export interface PoamRow {
  /** The item's uuid, else `#<index>`: identifies the row for edits. */
  key: string;
  controlId: string;
  itemUuid: string;
  title: string;
  evidence: string;
  status: string;
  /** `YYYY-MM-DD`, '' when none. */
  due: string;
  owner: string;
  /** The role that answers for it; '' = only a person. */
  ownerRole: string;
  effort?: number;
  /** Required controls that are items of this POA&M too (they come first). */
  prerequisites: string[];
  related: string[];
  /** Part of a "requires" cycle: ordered by effort only. */
  cyclic: boolean;
}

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

const controlOf = (props: { name: string; value: string; ns?: string }[] | undefined) =>
  getTalosProp(props, TALOS_PROP.assessedControl);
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

/** An item's key for edits: its uuid, else its position. */
export function poamItemKey(item: PoamItem, index: number): string {
  return item.uuid ?? `#${index}`;
}

function riskOf(poam: PlanOfActionAndMilestones, item: PoamItem): Risk | undefined {
  const id = item.relatedRisks?.[0]?.riskUuid;
  return poam.risks?.find((r) => r.uuid === id);
}

/** The first task of an item's remediation: it names the owner. */
export const poamTaskOf = (poam: PlanOfActionAndMilestones, item: PoamItem): RemediationTask | undefined => riskOf(poam, item)?.remediations?.[0]?.tasks?.[0];

/** The owner's role and name. `poam-item-owner` is what TALOS wrote before a role could be chosen (ADR-0099 §1). */
function ownerOf(poam: PlanOfActionAndMilestones, item: PoamItem): Pick<PoamRow, 'owner' | 'ownerRole'> {
  const entry = poamTaskOf(poam, item)?.responsibleRoles?.[0];
  const party = entry && peopleOf({ metadata: poam.metadata, list: [entry] }, entry)[0];
  return { owner: party?.name ?? '', ownerRole: entry && entry.roleId !== OWNER_ROLE_ID ? entry.roleId : '' };
}

/** Rows in the plan's order (prerequisites first, then effort); `factsOf` from the live catalog. */
export function poamRowsOf(
  poam: PlanOfActionAndMilestones,
  factsOf: (controlId: string) => ControlFacts | undefined,
): PoamRow[] {
  // Rows are keyed by item (an uploaded POA&M may have several items for one control, or no TALOS prop).
  const raw = poam.poamItems.map((item, i) => {
    const key = poamItemKey(item, i);
    const controlId = controlOf(item.props) ?? key;
    return { item, key, controlId, risk: riskOf(poam, item), facts: factsOf(controlId) };
  });
  const keysOfControl = new Map<string, string[]>();
  for (const r of raw)
    keysOfControl.set(r.controlId, [...(keysOfControl.get(r.controlId) ?? []), r.key]);
  const { order, cyclic } = orderPoamEntries(
    raw.map((r) => ({
      key: r.key,
      effort: r.facts?.effort,
      requires: (r.facts?.requires ?? []).flatMap((c) => keysOfControl.get(c) ?? []),
    })),
  );
  const byKey = new Map(raw.map((r) => [r.key, r]));
  return order.map((key) => {
    const { item, risk, facts, controlId } = byKey.get(key)!;
    return {
      key,
      controlId,
      itemUuid: item.uuid ?? '',
      title: item.title,
      evidence: item.description,
      status: (risk?.status as string) ?? 'open',
      due: risk?.deadline?.slice(0, 10) ?? '',
      ...ownerOf(poam, item),
      effort: facts?.effort,
      prerequisites: (facts?.requires ?? []).filter((r) => keysOfControl.has(r)),
      related: facts?.related ?? [],
      cyclic: cyclic.includes(key),
    };
  });
}

export interface PoamRowEdit {
  owner: string;
  ownerRole?: string;
  /** The role's name, for the document. */
  ownerRoleTitle?: string;
  /** The owner as TALOS knows them: the same party in every document (ADR-0100). */
  ownerParty?: Party;
  /** `YYYY-MM-DD` or '' for none. */
  due: string;
  status: RiskStatus | string;
}

/** A copy of `poam` with the item's owner, due date and status changed. */
export function withPoamRow(
  poam: PlanOfActionAndMilestones,
  controlId: string,
  edit: PoamRowEdit,
): PlanOfActionAndMilestones {
  const next = structuredClone(poam);
  // `controlId` may be a row key (item uuid or `#index`) or the control id of a TALOS-made item.
  const item =
    next.poamItems.find((it, i) => poamItemKey(it, i) === controlId) ??
    next.poamItems.find((it) => controlOf(it.props) === controlId);
  if (!item) return next;
  let risk = riskOf(next, item);
  if (!risk) {
    // An uploaded item without a risk: give it one, so status, due date and owner have a place.
    risk = {
      uuid: globalThis.crypto.randomUUID(),
      title: item.title,
      description: item.description,
      statement: item.description,
      status: 'open',
    };
    next.risks = [...(next.risks ?? []), risk];
    item.relatedRisks = [...(item.relatedRisks ?? []), { riskUuid: risk.uuid }];
  }
  risk.status = edit.status;
  if (edit.due) risk.deadline = `${edit.due}T23:59:59Z`;
  else delete risk.deadline;

  const response = (risk.remediations ??= [
    {
      uuid: globalThis.crypto.randomUUID(),
      lifecycle: 'planned',
      title: `Remediation: ${risk.title}`,
      description: '',
    },
  ])[0]!;
  const task = (response.tasks ??= [
    { uuid: globalThis.crypto.randomUUID(), type: 'action', title: `Remediate: ${risk.title}` },
  ])[0]!;
  // Somebody may have named more than this table shows: only a changed owner is written.
  const now = ownerOf(next, item);
  if (edit.owner.trim() === now.owner && (edit.ownerRole ?? '') === now.ownerRole) return next;
  const previous = task.responsibleRoles?.[0];
  const name = edit.owner.trim();
  const roleId = edit.ownerRole || (name ? OWNER_ROLE_ID : '');
  const others = (task.responsibleRoles ?? []).slice(1);
  if (!roleId) {
    if (others.length > 0) task.responsibleRoles = others;
    else delete task.responsibleRoles;
  } else {
    const party: Party | undefined = !name
      ? undefined
      : (next.metadata.parties?.find((p) => p.type === 'person' && p.name === name) ?? edit.ownerParty ?? { uuid: globalThis.crypto.randomUUID(), type: 'person', name });
    const title = roleId === OWNER_ROLE_ID ? 'POA&M item owner' : (edit.ownerRoleTitle ?? roleId);
    const { metadata, list } = changeResponsible({ metadata: next.metadata, list: undefined }, { id: roleId, title }, party ? [party] : [], 'roles');
    next.metadata = metadata;
    task.responsibleRoles = [...list, ...others];
  }
  const still = task.responsibleRoles?.[0]?.partyUuids ?? [];
  return withoutUnusedParties(next, (previous?.partyUuids ?? []).filter((uuid) => !still.includes(uuid)));
}


/** The results document a POA&M was made from (metadata link `rel=source`), if it is among `results`. */
export function poamResults(
  poam: PlanOfActionAndMilestones,
  results: readonly StoredArtifact<AssessmentResults>[],
): StoredArtifact<AssessmentResults> | undefined {
  const href = poam.metadata.links?.find((l) => l.rel === 'source')?.href;
  return findReferencedById({ href, backMatter: poam.backMatter }, results);
}

/** Items that are not closed although their deadline has passed. */
export function overdueItems(poam: PlanOfActionAndMilestones, today: string): { key: string; due: string }[] {
  return poam.poamItems.flatMap((item, i) => {
    const risk = riskOf(poam, item);
    const due = risk?.deadline?.slice(0, 10);
    return risk && risk.status !== 'closed' && due && due < today ? [{ key: item.uuid ?? poamItemKey(item, i), due }] : [];
  });
}

export interface PoamSummary {
  total: number;
  closed: number;
  /** Not closed. */
  open: number;
  /** Not closed and past its due date (`today`, `YYYY-MM-DD`). */
  overdue: number;
}

export function poamSummary(
  poam: PlanOfActionAndMilestones,
  today = new Date().toISOString().slice(0, 10),
): PoamSummary {
  const risks = poam.poamItems.map((item) => riskOf(poam, item));
  const closed = risks.filter((r) => r?.status === 'closed').length;
  const overdue = overdueItems(poam, today).length;
  return { total: poam.poamItems.length, closed, open: poam.poamItems.length - closed, overdue };
}

/** Apply only the changed fields to the item as it is in `poam` now (not as a table last drew it). */
export function withPoamRowPatch(
  poam: PlanOfActionAndMilestones,
  controlId: string,
  patch: Partial<PoamRowEdit>,
): PlanOfActionAndMilestones {
  const current = poamRowsOf(poam, () => undefined).find(
    (r) => r.key === controlId || r.controlId === controlId,
  );
  if (!current) return poam;
  return withPoamRow(poam, controlId, {
    owner: current.owner,
    ownerRole: current.ownerRole,
    due: current.due,
    status: current.status,
    ...patch,
  });
}
