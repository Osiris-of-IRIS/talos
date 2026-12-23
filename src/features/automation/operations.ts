// What a program can ask TALOS: find, read, propose (prototype, ADR-0092). One list, `tools/companion/operations.json`, for the
// companion, for Ollama and for checking what arrives. A program is not trusted: arguments that do not fit are refused.
// Decision IDs: ADR-0092, ADR-0055, ADR-0091.
import { Validator, type Schema } from '@cfworker/json-schema';
import { ArtifactRepository } from '@/data/artifactRepository';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { resolvePlanSsp } from '@/data/assessmentTags';
import { getDb, type StoredArtifact } from '@/data/db';
import { requirementStateResolver } from '@/data/requirementState';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { getControlLabel, getStatementProse } from '@/models/controlDisplay';
import { controlStatus } from '@/models/implementationStatus';
import type { OscalArtifactType } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useProposals, type Proposal } from './proposals';
import operations from '../../../tools/companion/operations.json';

export interface Operation {
  name: string;
  write: boolean;
  description: string;
  inputSchema: Schema;
}
export const OPERATIONS = operations as unknown as Operation[];

const DOCUMENTS: OscalArtifactType[] = ['catalog', 'profile', 'componentDefinition', 'systemSecurityPlan', 'assessmentPlan', 'assessmentResults', 'planOfActionAndMilestones', 'mappingCollection'];
const MAX_OPEN = 1000;

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();

async function search({ text, limit = 50 }: { text: string; limit?: number }) {
  const words = text.toLowerCase().split(/[\s-]+/).filter(Boolean);
  const documents = await Promise.all(
    DOCUMENTS.map(async (type) => (await ArtifactRepository.forType<{ metadata: { title: string } }>(type).getAll()).map((r) => ({ type: type as string, id: r.uuid, title: r.artifact.metadata.title }))),
  );
  const assets = (await (await getDb()).getAll('assets')).map((a) => ({ type: 'asset', id: a.assetId, title: a.name }));
  return [...assets, ...documents.flat()].filter((x) => words.every((w) => `${x.title} ${x.id}`.toLowerCase().includes(w))).slice(0, limit);
}

/** By uuid, or by the asset that its inventory names. */
async function findSsp(reference: string): Promise<StoredArtifact<SystemSecurityPlan>> {
  const all = await ssps();
  const found =
    all.find((r) => r.uuid === reference) ??
    all.find((r) => r.artifact.systemImplementation.inventoryItems?.some((i) => i.props?.some((p) => p.name === 'asset-id' && p.value === reference)));
  if (!found) throw new Error(`No SSP "${reference}". Use search to find it.`);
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
      requires: control ? getStatementProse(control) : '',
      noLongerRequired: state === 'removed' || state === 'withdrawn',
      status: controlStatus(requirement),
      descriptions: (requirement.byComponents ?? []).map((b) => ({ component: titles.get(b.componentUuid) ?? b.componentUuid, status: b.implementationStatus?.state, description: b.description })),
      byComponents: requirement.byComponents ?? [],
      componentTitle: (uuid: string) => titles.get(uuid) ?? uuid,
    };
  });
}
type SspControl = Awaited<ReturnType<typeof controlsOf>>[number];
const named = <T extends { id: string; label: string }>(controls: readonly T[], name: string) => controls.find((c) => c.id === name || c.label === name);

async function getSspControls({ ssp, status: wanted, limit = 200 }: { ssp: string; status?: string; limit?: number }) {
  const record = await findSsp(ssp);
  const all = (await controlsOf(record)).filter((c) => !wanted || c.status === wanted);
  return {
    ssp: { uuid: record.uuid, title: record.artifact.metadata.title },
    total: all.length,
    controls: all.slice(0, limit).map(({ id, label, title, requires, noLongerRequired, status, descriptions }) => ({ id, label, title, requires, noLongerRequired, status, descriptions })),
  };
}

function add(proposals: Proposal[]) {
  const open = useProposals.getState().proposals.filter((p) => p.state === 'open').length;
  if (open + proposals.length > MAX_OPEN) throw new Error('Too many open proposals. The user has to decide some first.');
  useProposals.setState((s) => ({ proposals: [...s.proposals, ...proposals] }));
}

interface Change {
  control: string;
  component?: string;
  status?: string;
  description?: string;
}
async function proposeImplementation({ ssp, reason, changes }: { ssp: string; reason: string; changes: Change[] }, source: string) {
  const record = await findSsp(ssp);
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
      id: globalThis.crypto.randomUUID(),
      source,
      reason,
      document: { uuid: record.uuid, title: record.artifact.metadata.title },
      control: { id: control.id, label: `${control.label} ${control.title}`.trim() },
      component: { uuid: by.componentUuid, title: control.componentTitle(by.componentUuid) },
      before,
      after,
      state: 'open',
    });
  }
  add(proposals);
  return { proposed: proposals.length, unchanged, unknown, nameTheComponent, note: 'The user of TALOS decides about each proposal.' };
}

async function findPlan(reference: string): Promise<StoredArtifact<AssessmentPlan>> {
  const plans = await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll();
  const byUuid = plans.find((p) => p.uuid === reference);
  if (byUuid) return byUuid;
  const all = await ssps();
  const ssp = await findSsp(reference).catch(() => undefined);
  const found = ssp && plans.find((p) => resolvePlanSsp(p.artifact, all)?.uuid === ssp.uuid);
  if (!found) throw new Error(`No assessment plan "${reference}". Use search to find it.`);
  return found;
}

interface Result {
  control: string;
  state: 'satisfied' | 'not-satisfied';
  evidence: string;
  date?: string;
}
async function proposeResults({ plan, tool, results }: { plan: string; tool: string; results: Result[] }, source: string) {
  const record = await findPlan(plan);
  const index = await loadWorkspaceIndex();
  const resolve = requirementStateResolver(index, undefined, undefined);
  const controls = assessmentRowsOf(record.artifact).map(({ controlId }) => {
    const { control } = resolve(controlId);
    return { id: controlId, label: control ? getControlLabel(control) : controlId, title: control?.title ?? '' };
  });
  const run = globalThis.crypto.randomUUID();
  const today = new Date().toISOString().slice(0, 10);
  const unknown = results.filter((r) => !named(controls, r.control)).map((r) => r.control);
  const proposals = results.flatMap((r): Proposal[] => {
    const control = named(controls, r.control);
    if (!control) return [];
    return [
      {
        kind: 'result',
        id: globalThis.crypto.randomUUID(),
        run,
        source,
        reason: tool,
        document: { uuid: record.uuid, title: record.artifact.metadata.title },
        control: { id: control.id, label: `${control.label} ${control.title}`.trim() },
        after: { state: r.state, evidence: r.evidence, date: r.date ?? today },
        state: 'open',
      },
    ];
  });
  add(proposals);
  return { proposed: proposals.length, unknown, note: 'The user of TALOS decides about each proposal.' };
}

/** Throws a message meant for the program that asked. */
export async function runOperation(name: string, args: unknown, source: string): Promise<unknown> {
  const operation = OPERATIONS.find((o) => o.name === name);
  if (!operation) throw new Error(`Unknown operation "${name}".`);
  const { valid, errors } = new Validator(operation.inputSchema, '2020-12').validate(args);
  if (!valid) throw new Error(`Arguments of ${name}: ${errors.map((e) => `${e.instanceLocation} ${e.error}`).join(' ')}`);
  switch (name) {
    case 'search':
      return search(args as Parameters<typeof search>[0]);
    case 'get_ssp_controls':
      return getSspControls(args as Parameters<typeof getSspControls>[0]);
    case 'propose_implementation':
      return proposeImplementation(args as Parameters<typeof proposeImplementation>[0], source);
    case 'propose_results':
      return proposeResults(args as Parameters<typeof proposeResults>[0], source);
    default:
      throw new Error(`${name} is not built.`);
  }
}
