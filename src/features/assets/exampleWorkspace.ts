/**
 * The example asset workspace shipped with the app (Community Institute Auckland, PO-provided 2026-11-18, client-pc
 * aligned to the golden mapping "IT-Systeme"; ADR-0042). Bundled — no network — but lazy-loaded
 * as its own chunk so the ~40 KB of JSON stays out of the app shell (docs/performance.md).
 *
 * Also owns the feature's observability: one structured log record per load (decision_ids,
 * per-entity counts, duration) and an in-memory per-mode load counter (low-cardinality metric,
 * same pattern as importVersionPolicy / upstreamFetch).
 *
 * The example's documents (SSPs, assessments) are loaded with it: src/data/exampleDocuments.ts.
 * Decision IDs: ADR-0042, ADR-0063, ADR-0002 (references ADR-0026, ADR-0031).
 */
import { parseAssetWorkspaceJson, type AssetWorkspace } from '@/models/asset';
import { parseProcessData, type ProcessData } from '@/models/businessProcess';
import type { WorkspaceLoadMode, WorkspaceMergeResult } from '@/models/assetWorkspaceMerge';
import type { ExampleDocumentsResult } from '@/data/exampleDocuments';
import { logger } from '@/shared/logger';

export const EXAMPLE_WORKSPACE_DECISION_IDS = ['ADR-0042', 'ADR-0063', 'ADR-0026', 'ADR-0031'];

/** Lazy-load and shape-check the shipped example workspace. */
export async function loadExampleWorkspace(): Promise<AssetWorkspace> {
  const mod = await import('@/data/examples/community-institute-asset-workspace.json');
  // Re-validate through the same parser as an uploaded workspace file: one code path, one notion
  // of a well-formed workspace (the contract test TEST-ASSET-05 checks the content itself).
  return parseAssetWorkspaceJson(JSON.stringify(mod.default));
}

/** The processes of the example, and the impact of its information types (ADR-0110). */
export async function loadExampleProcesses(): Promise<ProcessData> {
  const mod = await import('@/data/examples/community-institute-processes.json');
  return parseProcessData(JSON.stringify(mod.default));
}

/** `fresh` = the workspace was empty, so there was nothing to merge with or replace. */
export type ExampleLoadKind = WorkspaceLoadMode | 'fresh';

/** What one load did, for the caller's feedback and the log. */
export interface ExampleLoadResult extends WorkspaceMergeResult {
  documents: ExampleDocumentsResult;
}

export interface ExampleLoadStats {
  loads: number;
  byMode: Record<ExampleLoadKind, number>;
  failures: number;
}

function emptyStats(): ExampleLoadStats {
  return { loads: 0, byMode: { fresh: 0, merge: 0, replace: 0 }, failures: 0 };
}

let stats = emptyStats();

/** Snapshot of the load counters since app start (or the last test reset). */
export function getExampleLoadStats(): ExampleLoadStats {
  return { ...stats, byMode: { ...stats.byMode } };
}

export function _resetExampleLoadStatsForTests(): void {
  stats = emptyStats();
}

export function reportExampleLoaded(
  kind: ExampleLoadKind,
  result: ExampleLoadResult,
  durationMs: number,
): void {
  stats.loads++;
  stats.byMode[kind]++;
  logger.info('Example asset workspace loaded', EXAMPLE_WORKSPACE_DECISION_IDS, {
    mode: kind,
    assets: result.assets,
    assetTypes: result.assetTypes,
    documents: result.documents,
    totalAssets: result.workspace.assets.length,
    totalAssetTypes: result.workspace.assetTypes.length,
    durationMs,
  });
}

export function reportExampleLoadFailed(mode: WorkspaceLoadMode, error: unknown): void {
  stats.failures++;
  logger.error('Example asset workspace could not be loaded', EXAMPLE_WORKSPACE_DECISION_IDS, {
    mode,
    detail: error instanceof Error ? error.message : String(error),
  });
}
