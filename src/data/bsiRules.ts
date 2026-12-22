/**
 * BSI's own rules for OSCAL files, checked on import (ADR-0061). BSI publishes them as a JSON schema
 * ("overlay") that validates next to the NIST schema. TALOS loads the live file once per session and
 * falls back to the bundled copy (`schemas/bsi/`) when it cannot be loaded or used.
 *
 * The page's Content-Security-Policy forbids `eval`, so Ajv cannot compile a schema that arrives at
 * runtime; `@cfworker/json-schema` interprets it instead. Interpreter and bundled copy are lazy chunks.
 *
 * Findings only inform: they are no compliance issues, never block an input or an export, and a check
 * that fails never affects the import. Decision IDs: ADR-0061, ADR-0039, ADR-0002.
 */
import { BSI_OVERLAY_URL } from '@/config';
import { findingsFromErrors, usesBsiProperties, type BsiCheck, type RuleError } from '@/models/bsiFindings';
import { logger } from '@/shared/logger';
import { fetchUpstream, reportUpstreamFailure, toUpstreamProblem, type UpstreamFetchDeps } from './upstreamFetch';

export const BSI_RULES_DECISION_IDS = ['ADR-0061'];

const OVERLAY_ID = /^urn:bsi:sdt:oscal-overlay:(.+)$/;
/** The import is done by then, and the bundled copy is at hand: one short attempt is enough. */
const LIVE_FETCH: UpstreamFetchDeps = { timeoutMs: 5_000, retries: 0 };

type Schema = Record<string, unknown> & { $id: string; properties: Record<string, unknown> };

interface Overlay {
  schema: Schema;
  version: string;
  source: BsiCheck['overlaySource'];
  validate: (doc: unknown) => RuleError[];
}

export type BsiRulesOutcome =
  | { status: 'checked'; check: BsiCheck }
  /** Not a BSI file, or a model BSI has no rules for. */
  | { status: 'not-applicable' }
  | { status: 'failed' };

export interface BsiRulesStats {
  checks: number;
  withFindings: number;
  bundledUsed: number;
  failed: number;
  totalMs: number;
}

const ZERO: BsiRulesStats = { checks: 0, withFindings: 0, bundledUsed: 0, failed: 0, totalMs: 0 };
let stats = { ...ZERO };
let live: Promise<Overlay> | null = null;

export function getBsiRulesStats(): BsiRulesStats {
  return { ...stats };
}

export function _resetBsiRulesForTests(): void {
  stats = { ...ZERO };
  live = null;
}

async function toOverlay(raw: unknown, source: Overlay['source']): Promise<Overlay> {
  const schema = raw as Partial<Schema> | null;
  const version = OVERLAY_ID.exec(String(schema?.$id))?.[1];
  if (!schema || !version || typeof schema.properties !== 'object') throw new Error('Not a BSI overlay schema.');
  if (!String(schema.$schema).includes('draft-07')) throw new Error(`Unsupported schema draft ${String(schema.$schema)}.`);
  const { Validator } = await import('@cfworker/json-schema');
  const validator = new Validator(schema as object, '7', false);
  return { schema: schema as Schema, version, source, validate: (doc) => validator.validate(doc).errors };
}

function loadLive(deps: UpstreamFetchDeps): Promise<Overlay> {
  if (!live) {
    const attempt = fetchUpstream(BSI_OVERLAY_URL, 'json', { ...LIVE_FETCH, ...deps }).then((raw) => toOverlay(raw, 'live'));
    live = attempt;
    // Offline now does not mean offline for the whole session.
    attempt.catch(() => {
      if (live === attempt) live = null;
    });
  }
  return live;
}

async function loadBundled(): Promise<Overlay> {
  return toOverlay((await import('../../schemas/bsi/bsi_oscal_overlay_schema.json')).default, 'bundled');
}

/** The root key of an OSCAL document (`$schema` may stand next to it). */
function wrapperKey(doc: unknown): string | undefined {
  return Object.keys((doc ?? {}) as object).find((k) => k !== '$schema');
}

function run(overlay: Overlay, doc: unknown): BsiRulesOutcome {
  const key = wrapperKey(doc);
  if (!key || !(key in overlay.schema.properties)) return { status: 'not-applicable' };
  return {
    status: 'checked',
    check: {
      checkedAt: new Date().toISOString(),
      overlayVersion: overlay.version,
      overlaySource: overlay.source,
      findings: findingsFromErrors(overlay.validate(doc), overlay.schema, doc),
    },
  };
}

/** Check a file as it was imported (wire form). Never throws. */
export async function checkBsiRules(
  doc: unknown,
  options: { fromLibrary?: boolean } = {},
  deps: UpstreamFetchDeps = {},
): Promise<BsiRulesOutcome> {
  try {
    if (!options.fromLibrary && !usesBsiProperties(doc)) return { status: 'not-applicable' };
    let t0 = performance.now();
    let outcome: BsiRulesOutcome;
    try {
      const overlay = await loadLive(deps);
      t0 = performance.now();
      outcome = run(overlay, doc);
    } catch (e) {
      reportUpstreamFailure(toUpstreamProblem('bsi-rules', BSI_OVERLAY_URL, e), true);
      logger.warn('BSI rules: live file not usable, using the bundled copy', BSI_RULES_DECISION_IDS, {
        error: e instanceof Error ? e.message.slice(0, 200) : String(e),
      });
      const overlay = await loadBundled();
      t0 = performance.now();
      outcome = run(overlay, doc);
    }
    if (outcome.status !== 'checked') return outcome;
    const { check } = outcome;
    const durationMs = Math.round(performance.now() - t0);
    stats.checks++;
    stats.totalMs += durationMs;
    if (check.findings.length > 0) stats.withFindings++;
    if (check.overlaySource === 'bundled') stats.bundledUsed++;
    logger.info('BSI rules checked', BSI_RULES_DECISION_IDS, {
      model: wrapperKey(doc),
      findings: check.findings.length,
      overlayVersion: check.overlayVersion,
      overlaySource: check.overlaySource,
      durationMs,
    });
    return outcome;
  } catch (e) {
    stats.failed++;
    logger.error('BSI rules check failed', BSI_RULES_DECISION_IDS, { error: e instanceof Error ? e.message : String(e) });
    return { status: 'failed' };
  }
}
