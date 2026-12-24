/**
 * OSCAL compliance checking service (ADR-0040) — the single module behind every place TALOS asks
 * "is this artifact compliant?": export (draft warning), the compliance gate for workflow inputs,
 * and the compliance badge/issue list in editors, detail and list pages.
 *
 * Compliant = the export document validates against the vendored NIST schema of its model AND no
 * TALOS rule of severity `error` fails (src/data/talosRules.ts: references — ADR-0067 §3).
 * The ADR-0019 creator is a `warning` (PO 2026-12-06): listed, never non-compliant, never a gate
 * block. Issues carry `source: 'schema' | 'talos'`; schema issues come first.
 *
 * Strategy (docs/performance.md): validation runs on demand, never per keystroke —
 *  - schema results of stored records are memoized by `type|uuid|updatedAt` (bounded), so a list
 *    page, a picker and a detail page share one schema validation per saved revision;
 *  - editor drafts are memoized by object identity (a WeakMap), and editors debounce (see
 *    `useArtifactCompliance`), so typing re-validates at most once per pause;
 *  - the TALOS rules are cheap and re-evaluated against the current workspace: for SSPs the stored
 *    profiles and catalogs are read (one IndexedDB `getAll` each) and their revisions are part of
 *    the cache key, so a deleted or added profile/catalog is noticed without a new SSP revision;
 *  - the validator chunk of a model is loaded on first use (src/models/schemaValidator.ts).
 * Every composed check and gate decision is logged with decision_ids and counted (`getComplianceStats`).
 *
 * Decision IDs: ADR-0040, ADR-0019, ADR-0002.
 */
import { buildExportDocument } from '@/models/exportDocument';
import { parseOscalDocument } from '@/models/envelope';
import { loadSchemaValidator } from '@/models/schemaValidator';
import {
  gateDecision,
  issuesFromSchemaErrors,
  pathFor,
  isBlockingIssue,
  type ComplianceIssue,
  type ComplianceReport,
  type GateDecision,
} from '@/models/compliance';
import { OSCAL_AUTHORING_VERSION, type Metadata, type OscalArtifactType } from '@/models/oscalBase';
import { logger } from '@/shared/logger';
import { workspaceDocuments } from './workspaceDocuments';
import { duplicateIdFindings } from './duplicateIds';
import { isResolvedCatalog } from './resolvedCatalog';
import { ruleContextTypes, talosRuleFindings, type TalosRuleContext, type TalosRuleFinding } from './talosRules';
import type { StoredArtifact } from './db';

export const COMPLIANCE_DECISION_IDS = ['ADR-0040'];

export interface ComplianceStats {
  checks: number;
  compliant: number;
  nonCompliant: number;
  unchecked: number;
  /** checks with at least one TALOS-rule finding (creator warning, open reference) */
  talosRuleViolations: number;
  /** checks with at least one warning (missing creator, PO 2026-12-06) */
  withWarnings: number;
  /** cumulative schema validation wall time (ms), incl. building the export document */
  totalMs: number;
  gateAllowed: number;
  gateBlocked: number;
  compliantExports: number;
  draftExports: number;
}

const ZERO: ComplianceStats = {
  checks: 0,
  compliant: 0,
  nonCompliant: 0,
  unchecked: 0,
  talosRuleViolations: 0,
  withWarnings: 0,
  totalMs: 0,
  gateAllowed: 0,
  gateBlocked: 0,
  compliantExports: 0,
  draftExports: 0,
};
let stats: ComplianceStats = { ...ZERO };

export function getComplianceStats(): ComplianceStats {
  return { ...stats };
}

/** Schema-only result of one validation, kept with its export document (issue paths). */
interface SchemaResult {
  report: ComplianceReport;
  doc: unknown;
  /** Depends on the document alone, so it is found once per revision like the schema issues (ADR-0088). */
  duplicateIds: TalosRuleFinding[];
}

const RECORD_CACHE_LIMIT = 500;
let schemaRecordCache = new Map<string, Promise<SchemaResult>>();
let schemaArtifactCache = new WeakMap<object, Map<OscalArtifactType, Promise<SchemaResult>>>();
let recordCache = new Map<string, Promise<ComplianceReport>>();
let artifactCache = new WeakMap<object, Map<string, Promise<ComplianceReport>>>();

export function _resetComplianceForTests(): void {
  stats = { ...ZERO };
  schemaRecordCache = new Map();
  schemaArtifactCache = new WeakMap();
  recordCache = new Map();
  artifactCache = new WeakMap();
}

function now(): number {
  return globalThis.performance?.now() ?? Date.now();
}

function remember<K, V>(cache: Map<K, V>, key: K, value: V): V {
  cache.set(key, value);
  if (cache.size > RECORD_CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return value;
}

/** Validate an already-built export (wire) document of `type` against its schema only. */
export async function checkDocumentCompliance(
  type: OscalArtifactType,
  doc: unknown,
): Promise<ComplianceReport> {
  const loaded = await loadSchemaValidator(type);
  if (!loaded) return { status: 'unchecked', oscalVersion: OSCAL_AUTHORING_VERSION, issues: [] };
  const ok = loaded.validate(doc);
  const issues: ComplianceIssue[] = ok
    ? []
    : issuesFromSchemaErrors(loaded.validate.errors ?? [], doc, loaded.patternDatatypes).map((i) => ({
        ...i,
        source: 'schema' as const,
      }));
  return {
    status: issues.length === 0 ? 'compliant' : 'non-compliant',
    oscalVersion: OSCAL_AUTHORING_VERSION,
    schemaId: loaded.schemaId,
    issues,
  };
}

async function runSchemaCheck(type: OscalArtifactType, artifact: unknown): Promise<SchemaResult> {
  const t0 = now();
  const doc = buildExportDocument(type, artifact);
  const report = await checkDocumentCompliance(type, doc);
  stats.totalMs += Math.round(now() - t0);
  return { report, doc, duplicateIds: duplicateIdFindings(doc) };
}

/** Workspace context the TALOS rules need for `type`, and a signature of it for the cache key. */
async function ruleContext(
  type: OscalArtifactType,
  libraryPath?: string,
): Promise<{ context: TalosRuleContext; signature: string }> {
  let documents: StoredArtifact[] = [];
  try {
    documents = await workspaceDocuments(ruleContextTypes(type));
  } catch (e) {
    // Fail closed: without the workspace every reference into it counts as unresolved.
    logger.warn('Compliance check: workspace documents unavailable', COMPLIANCE_DECISION_IDS, {
      error: e instanceof Error ? e.message : String(e),
    });
  }
  const signature = documents
    .map((d) => `${d.uuid}@${d.updatedAt}`)
    .sort()
    .join(',');
  return { context: { documents, libraryPath }, signature };
}

function exportedModel(doc: unknown, fallback: unknown): unknown {
  try {
    return parseOscalDocument(doc).artifact;
  } catch {
    return fallback;
  }
}

/** Schema result + TALOS-rule findings → the report every consumer sees; counted and logged once. */
function compose(
  type: OscalArtifactType,
  artifact: unknown,
  schema: SchemaResult,
  context: TalosRuleContext,
  logContext: Record<string, unknown>,
): ComplianceReport {
  // The rules read the document TALOS would export (same as the schema), back in model form — so
  // they see exactly what is validated and downloaded, whatever shape the stored record has.
  const model = exportedModel(schema.doc, artifact);
  const mayRepeatIds = type === 'catalog' && isResolvedCatalog((model as { metadata?: Metadata }).metadata, context);
  const findings = [...talosRuleFindings(type, model, context), ...(mayRepeatIds ? [] : schema.duplicateIds)];
  const talos: ComplianceIssue[] = findings.map((f) => ({
    pointer: f.pointer,
    path: pathFor(schema.doc, f.pointer),
    code: f.code,
    params: f.params,
    source: 'talos' as const,
    severity: f.severity,
  }));
  const issues = [...schema.report.issues, ...talos];
  const blocking = issues.filter(isBlockingIssue).length;
  const warnings = issues.length - blocking;
  const status =
    schema.report.status === 'unchecked' ? 'unchecked' : blocking === 0 ? 'compliant' : 'non-compliant';
  stats.checks++;
  if (status === 'compliant') stats.compliant++;
  else if (status === 'unchecked') stats.unchecked++;
  else stats.nonCompliant++;
  if (talos.length > 0) stats.talosRuleViolations++;
  if (warnings > 0) stats.withWarnings++;
  if (status === 'non-compliant') {
    logger.info('OSCAL compliance check: not compliant', COMPLIANCE_DECISION_IDS, {
      type,
      ...logContext,
      issues: issues.length,
      schemaIssues: schema.report.issues.length,
      talosIssues: talos.length,
      warnings,
      firstIssue: issues[0]?.pointer,
    });
  }
  return { ...schema.report, status, issues };
}

/** Check an artifact (e.g. an editor draft). Memoized by object identity — pass a new object per edit. */
export async function checkArtifactCompliance(
  type: OscalArtifactType,
  artifact: object,
): Promise<ComplianceReport> {
  let schemaPerType = schemaArtifactCache.get(artifact);
  if (!schemaPerType) {
    schemaPerType = new Map();
    schemaArtifactCache.set(artifact, schemaPerType);
  }
  let schema = schemaPerType.get(type);
  if (!schema) {
    schema = runSchemaCheck(type, artifact);
    schemaPerType.set(type, schema);
  }
  const { context, signature } = await ruleContext(type);
  let perKey = artifactCache.get(artifact);
  if (!perKey) {
    perKey = new Map();
    artifactCache.set(artifact, perKey);
  }
  const key = `${type}|${signature}`;
  let p = perKey.get(key);
  if (!p) {
    p = schema.then((r) => compose(type, artifact, r, context, { source: 'draft' }));
    perKey.set(key, p);
  }
  return p;
}

/** Check a stored record. Schema memoized per saved revision; rules per revision + workspace context. */
export async function checkRecordCompliance(record: StoredArtifact): Promise<ComplianceReport> {
  if (!record.updatedAt) return checkArtifactCompliance(record.type, record.artifact as object);
  const revision = `${record.type}|${record.uuid}|${record.updatedAt}`;
  const schema =
    schemaRecordCache.get(revision) ??
    remember(schemaRecordCache, revision, runSchemaCheck(record.type, record.artifact));
  const { context, signature } = await ruleContext(record.type, record.identity?.libraryPath);
  const key = `${revision}|${signature}`;
  return (
    recordCache.get(key) ??
    remember(
      recordCache,
      key,
      schema.then((r) =>
        compose(record.type, record.artifact, r, context, { uuid: record.uuid, origin: record.origin }),
      ),
    )
  );
}

/** Where a workflow input is consumed (log context + low-cardinality metric label). */
export type GateConsumer =
  | 'ssp-import-profile'
  | 'ssp-component-import'
  | 'profile-import'
  | 'profile-assistant-source'
  | 'cdef-import'
  | 'cdef-control-implementation-source'
  | 'cdef-assistant-source'
  | 'bootstrap-baseline'
  | 'assessment-plan-ssp'
  | 'assessment-results-plan'
  | 'poam-results'
  | 'poam-ssp'
  | 'mapping-resource';

/** Log + count one compliance-gate decision (ADR-0040). */
export function recordGateDecision(
  decision: GateDecision,
  consumer: GateConsumer,
  record: StoredArtifact,
): void {
  if (decision.usable) {
    stats.gateAllowed++;
    return;
  }
  if (decision.reason === 'pending') return;
  stats.gateBlocked++;
  logger.warn(
    'Compliance gate: non-compliant artifact refused as workflow input',
    COMPLIANCE_DECISION_IDS,
    {
      consumer,
      type: record.type,
      uuid: record.uuid,
      reason: decision.reason,
      issues: decision.report.issues.length,
    },
  );
}

/** Check `record` and decide whether it may be used as an input of `consumer`. */
export async function gateRecord(
  record: StoredArtifact,
  consumer: GateConsumer,
): Promise<GateDecision> {
  const decision = gateDecision(await checkRecordCompliance(record));
  recordGateDecision(decision, consumer, record);
  return decision;
}

/**
 * Validate on export (ADR-0040 §5): a compliant artifact downloads at once, anything else only as a
 * draft after the dialog. Nothing blocks a download any more — a missing creator (ADR-0019) is a
 * TALOS-rule issue in the report (PO decision 2026-12-05).
 */
export async function prepareExport(record: StoredArtifact): Promise<ComplianceReport> {
  return checkRecordCompliance(record);
}

/** A draft is anything not known to be compliant (non-compliant or unchecked). */
export function isDraftExport(report: ComplianceReport): boolean {
  return report.status !== 'compliant';
}

/** Count (and log, for drafts) a completed download. */
export function recordExport(record: StoredArtifact, report: ComplianceReport): void {
  if (report.status === 'compliant') {
    stats.compliantExports++;
    return;
  }
  stats.draftExports++;
  logger.warn('Exported a non-compliant artifact as a draft', COMPLIANCE_DECISION_IDS, {
    type: record.type,
    uuid: record.uuid,
    issues: report.issues.length,
  });
}

export interface BulkExportPlan {
  /** included only after the user confirms the draft dialog (`-draft` filename suffix) */
  drafts: { record: StoredArtifact; report: ComplianceReport }[];
  compliant: { record: StoredArtifact; report: ComplianceReport }[];
}

export async function planBulkExport(records: StoredArtifact[]): Promise<BulkExportPlan> {
  const plan: BulkExportPlan = { drafts: [], compliant: [] };
  for (const record of records) {
    const report = await checkRecordCompliance(record);
    (isDraftExport(report) ? plan.drafts : plan.compliant).push({ record, report });
  }
  return plan;
}
