// What a program can ask TALOS: find, read, propose (ADR-0092). One list, `tools/companion/operations.json`, for the
// companion, for Ollama and for checking what arrives. A program is not trusted: arguments that do not fit are refused.
// Decision IDs: ADR-0092, ADR-0055, ADR-0091.
import { Validator, type Schema } from '@cfworker/json-schema';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import type { StoredArtifact } from '@/data/db';
import { latestFindings } from '@/data/latestFindings';
import { requirementStateResolver } from '@/data/requirementState';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { UserError } from '@/models/appMessage';
import { getControlLabel, getStatementProse } from '@/models/controlDisplay';
import { isFutureDay, isRealDay } from '@/models/day';
import { controlStatus } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import { addProposals, type Proposal, type Sharing } from './store';
import { assetIdsOf, visibleWorkspace } from './visible';
import operations from '../../../tools/companion/operations.json';

export interface Operation {
  name: string;
  write: boolean;
  description: string;
  inputSchema: Schema;
}
export const OPERATIONS = operations as unknown as Operation[];

/** Who asks, and what they may read. */
interface Asker {
  source: string;
  sharing: Sharing;
}

async function search({ text, limit = 50 }: { text: string; limit?: number }, { sharing }: Asker) {
  const words = text.toLowerCase().split(/[\s-]+/).filter(Boolean);
  const { assets, ssps, plans, results, poams, profiles, others } = await visibleWorkspace(sharing);
  const documents = [ssps, plans, results, poams, profiles, others].flat().map((r) => ({ type: r.type as string, id: r.uuid, title: r.artifact.metadata.title }));
  return [...assets.map((a) => ({ type: 'asset', id: a.assetId, title: a.name })), ...documents]
    .filter((x) => words.every((w) => `${x.title} ${x.id}`.toLowerCase().includes(w)))
    .slice(0, limit);
}

/** The same for what does not exist and what was not shared. */
const notFound = (what: string, reference: string) => new Error(`No ${what} "${reference}" among what the user shared in TALOS. Use search to see what there is.`);

/** By uuid, or by the asset that its inventory names. */
async function findSsp(reference: string, { sharing }: Asker): Promise<StoredArtifact<SystemSecurityPlan>> {
  const { ssps } = await visibleWorkspace(sharing);
  const found = ssps.find((r) => r.uuid === reference) ?? ssps.find((r) => assetIdsOf(r.artifact).includes(reference));
  if (!found) throw notFound('SSP', reference);
  return found;
}

async function controlsOf({ artifact }: StoredArtifact<SystemSecurityPlan>) {
  const resolve = requirementStateResolver(await loadWorkspaceIndex(), artifact.importProfile.href, artifact.backMatter);
  const titles = new Map(artifact.systemImplementation.components.map((c) => [c.uuid, c.title]));
  return artifact.controlImplementation.implementedRequirements.map((requirement) => {
    const { state, control } = resolve(requirement.controlId);
    return {
      id: requirement.controlId,
      label: control ? getControlLabel(control) : requirement.controlId,
      title: control?.title ?? '',
      known: control !== undefined,
      requires: control ? getStatementProse(control) : '',
      noLongerRequired: state === 'removed' || state === 'withdrawn',
      status: controlStatus(requirement, control),
      descriptions: (requirement.byComponents ?? []).map((b) => ({ component: titles.get(b.componentUuid) ?? b.componentUuid, status: b.implementationStatus?.state, description: b.description })),
      byComponents: requirement.byComponents ?? [],
      componentTitle: (uuid: string) => titles.get(uuid) ?? uuid,
    };
  });
}
type SspControl = Awaited<ReturnType<typeof controlsOf>>[number];
const named = <T extends { id: string; label: string }>(controls: readonly T[], name: string) => controls.find((c) => c.id === name || c.label === name);

async function getSspControls({ ssp, status: wanted, limit = 200 }: { ssp: string; status?: string; limit?: number }, asker: Asker) {
  const record = await findSsp(ssp, asker);
  const all = (await controlsOf(record)).filter((c) => !wanted || c.status === wanted);
  return {
    ssp: { uuid: record.uuid, title: record.artifact.metadata.title },
    total: all.length,
    controls: all.slice(0, limit).map(({ id, label, title, requires, noLongerRequired, status, descriptions }) => ({ id, label, title, requires, noLongerRequired, status, descriptions })),
  };
}

/** What all proposals of one call have in common. */
const call = (record: StoredArtifact<{ metadata: { title: string } }>, reason: string, { source }: Asker) => ({
  run: globalThis.crypto.randomUUID(),
  created: new Date().toISOString(),
  source,
  reason,
  document: { uuid: record.uuid, title: record.artifact.metadata.title },
  state: 'open' as const,
});
/** A program passes it on: users ask it where the drafts are. With the names of the page in both languages. */
const NOTE =
  'Nothing has changed yet. Tell the user to check each proposal in TALOS under "Settings" > "Automation" > "Proposals" (in German "Einstellungen" > "Automatisierung" > "Vorschläge") and to accept or reject it there.';

interface Change {
  control: string;
  component?: string;
  status?: string;
  description?: string;
}
async function proposeImplementation({ ssp, reason, changes }: { ssp: string; reason: string; changes: Change[] }, asker: Asker) {
  const record = await findSsp(ssp, asker);
  const common = call(record, reason, asker);
  const controls = await controlsOf(record);
  const proposals: Proposal[] = [];
  const unknown: string[] = [];
  const nameTheComponent: { control: string; components: string[] }[] = [];
  let unchanged = 0;
  const componentOf = (c: SspControl, title: string | undefined) => (title ? c.byComponents.find((b) => c.componentTitle(b.componentUuid) === title) : c.byComponents.length === 1 ? c.byComponents[0] : undefined);
  for (const change of changes) {
    const control = named(controls, change.control);
    if (!control) {
      unknown.push(change.control);
      continue;
    }
    const by = componentOf(control, change.component);
    if (!by) {
      nameTheComponent.push({ control: change.control, components: control.descriptions.map((d) => d.component) });
      continue;
    }
    const before = { status: by.implementationStatus?.state, description: by.description };
    const after = { status: change.status ?? before.status, description: change.description ?? before.description };
    if (after.status === before.status && after.description === before.description) {
      unchanged++;
      continue;
    }
    proposals.push({
      kind: 'implementation',
      ...common,
      id: globalThis.crypto.randomUUID(),
      control: { id: control.id, label: `${control.label} ${control.title}`.trim() },
      component: { uuid: by.componentUuid, title: control.componentTitle(by.componentUuid) },
      before,
      after,
    });
  }
  await addProposals(proposals);
  return { proposed: proposals.length, unchanged, unknown, nameTheComponent, note: NOTE };
}

async function findPlan(reference: string, { sharing }: Asker): Promise<StoredArtifact<AssessmentPlan>> {
  const { ssps, plans } = await visibleWorkspace(sharing);
  const ssp = ssps.find((r) => assetIdsOf(r.artifact).includes(reference));
  const found = plans.find((p) => p.uuid === reference) ?? (ssp && plans.find((p) => resolvePlanSsp(p.artifact, ssps)?.uuid === ssp.uuid));
  if (!found) throw notFound('assessment plan', reference);
  return found;
}

interface Result {
  control: string;
  state: 'satisfied' | 'not-satisfied';
  evidence: string;
  date?: string;
  method?: string;
}
/** Tools check a control with many rules. It is satisfied when all of them are; what failed stands first, nothing is dropped. */
function outcomeOf(results: readonly Result[]): { state: Result['state']; evidence: string; date: string; methods: string[] } {
  const failed = results.filter((r) => r.state === 'not-satisfied');
  const today = new Date().toISOString().slice(0, 10);
  return {
    state: failed.length > 0 ? 'not-satisfied' : 'satisfied',
    evidence: results.length === 1 ? results[0]!.evidence : [...failed, ...results.filter((r) => r.state === 'satisfied')].map((r) => `${r.state}: ${r.evidence}`).join('\n\n'),
    date: results.map((r) => r.date ?? today).sort().at(-1)!,
    methods: [...new Set(results.flatMap((r) => r.method ?? []))],
  };
}

async function proposeResults({ plan, tool, results }: { plan: string; tool: string; results: Result[] }, asker: Asker) {
  const record = await findPlan(plan, asker);
  const resolve = requirementStateResolver(await loadWorkspaceIndex(), undefined, undefined);
  const controls = assessmentRowsOf(record.artifact).map(({ controlId }) => {
    const { control } = resolve(controlId);
    return { id: controlId, label: control ? getControlLabel(control) : controlId, title: control?.title ?? '' };
  });
  for (const { control, date } of results) {
    if (date === undefined || (isRealDay(date) && !isFutureDay(date))) continue;
    throw new UserError('result-date', { control, date }, `The date ${date} of control ${control} is in the future or does not exist.`);
  }
  const common = call(record, tool, asker);
  const unknown = results.filter((r) => !named(controls, r.control)).map((r) => r.control);
  const byControl = new Map<(typeof controls)[number], Result[]>();
  for (const r of results) {
    const control = named(controls, r.control);
    if (control) byControl.set(control, [...(byControl.get(control) ?? []), r]);
  }
  const proposals = [...byControl].map(
    ([control, all]): Proposal => ({
      kind: 'result',
      ...common,
      id: globalThis.crypto.randomUUID(),
      control: { id: control.id, label: `${control.label} ${control.title}`.trim() },
      after: outcomeOf(all),
    }),
  );
  await addProposals(proposals);
  return { proposed: proposals.length, unknown, note: NOTE };
}

async function proposePlan({ ssp, title, reason }: { ssp: string; title: string; reason: string }, asker: Asker) {
  const record = await findSsp(ssp, asker);
  const size = (await controlsOf(record)).filter((c) => c.known && !c.noLongerRequired).length;
  if (size === 0) throw new Error('TALOS knows none of the controls of this SSP. The user has to load their catalog first.');
  await addProposals([{ kind: 'document', type: 'assessmentPlan', ...call(record, reason, asker), id: globalThis.crypto.randomUUID(), title, size }]);
  return { proposed: 1, note: NOTE };
}

async function proposePoam({ results, reason }: { results: string; reason: string }, asker: Asker) {
  const record = (await visibleWorkspace(asker.sharing)).results.find((r) => r.uuid === results);
  if (!record) throw notFound('assessment results', results);
  const size = [...latestFindings([record.artifact]).values()].filter((f) => f.finding.target.status.state === 'not-satisfied').length;
  if (size === 0) throw new Error('No control in these results is not satisfied, so there is nothing to plan.');
  await addProposals([{ kind: 'document', type: 'planOfActionAndMilestones', ...call(record, reason, asker), id: globalThis.crypto.randomUUID(), title: record.artifact.metadata.title, size }]);
  return { proposed: 1, note: NOTE };
}

const RUN: Record<string, (args: never, asker: Asker) => Promise<unknown>> = {
  search,
  get_ssp_controls: getSspControls,
  propose_implementation: proposeImplementation,
  propose_results: proposeResults,
  propose_plan: proposePlan,
  propose_poam: proposePoam,
};

/** Throws a message meant for the program that asked. */
export async function runOperation(name: string, args: unknown, source: string, sharing: Sharing): Promise<unknown> {
  const operation = OPERATIONS.find((o) => o.name === name);
  if (!operation) throw new Error(`Unknown operation "${name}".`);
  const { valid, errors } = new Validator(operation.inputSchema, '2020-12').validate(args);
  if (!valid) throw new Error(`Arguments of ${name}: ${errors.map((e) => `${e.instanceLocation} ${e.error}`).join(' ')}`);
  const run = RUN[name];
  if (!run) throw new Error(`${name} is not built.`);
  return run(args as never, { source, sharing });
}
