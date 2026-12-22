/**
 * Loads BSI's taxonomy mapping for a catalog (ADR-0070): the live file, once per session and document, with
 * the bundled copy (`schemas/bsi/taxonomy/`, a lazy chunk) when it cannot be loaded or read. The library
 * index lists the mappings by document-id; a catalog without one causes no request.
 *
 * BSI's mapping names the root uuid of the version it was made for, which changes with every publication,
 * so only the document-id is compared. Decision IDs: ADR-0070, ADR-0039.
 */
import { libraryRawUrl } from '@/config';
import type { Catalog } from '@/models/catalog';
import { parseTaxonomy, type Taxonomy } from '@/models/taxonomy';
import { logger } from '@/shared/logger';
import { getLibraryManifest } from './libraryManifest';
import { fetchUpstream, reportUpstreamFailure, toUpstreamProblem, type UpstreamFetchDeps } from './upstreamFetch';

export const TAXONOMY_DECISION_IDS = ['ADR-0070'];

/** The page shows the groups meanwhile, and the bundled copy is at hand: one short attempt is enough. */
const LIVE_FETCH: UpstreamFetchDeps = { timeoutMs: 5_000, retries: 0 };

export interface LoadedTaxonomy {
  taxonomy: Taxonomy;
  source: 'live' | 'bundled';
}

const bundled = import.meta.glob<{ default: unknown }>('../../schemas/bsi/taxonomy/*.taxonomy.json');
const live = new Map<string, Promise<Taxonomy>>();

export function _resetTaxonomyForTests(): void {
  live.clear();
}

function parseFor(documentId: string, raw: unknown): Taxonomy {
  const taxonomy = parseTaxonomy(raw);
  if (!taxonomy.documentIds.includes(documentId)) throw new Error('The taxonomy mapping is for another document.');
  return taxonomy;
}

function loadLive(documentId: string, url: string, deps: UpstreamFetchDeps): Promise<Taxonomy> {
  let attempt = live.get(documentId);
  if (!attempt) {
    attempt = fetchUpstream(url, 'json', { ...LIVE_FETCH, ...deps }).then((raw) => parseFor(documentId, raw));
    live.set(documentId, attempt);
    // Offline now does not mean offline for the whole session.
    attempt.catch(() => live.delete(documentId));
  }
  return attempt;
}

/** The catalog's mapping; undefined when BSI has none for it. Rejects only if the bundled copy fails too. */
export async function loadTaxonomy(catalog: Catalog, deps: UpstreamFetchDeps = {}): Promise<LoadedTaxonomy | undefined> {
  const mappings = getLibraryManifest().taxonomies ?? {};
  const documentId = catalog.metadata.documentIds?.map((d) => d.identifier.trim().toLowerCase()).find((id) => Object.hasOwn(mappings, id));
  if (!documentId) return undefined;
  const url = libraryRawUrl(mappings[documentId]!);
  const started = performance.now();
  try {
    const taxonomy = await loadLive(documentId, url, deps);
    logger.info('BSI taxonomy loaded', TAXONOMY_DECISION_IDS, {
      documentId,
      groups: taxonomy.groups.length,
      durationMs: Math.round(performance.now() - started),
    });
    return { taxonomy, source: 'live' };
  } catch (e) {
    const load = bundled[`../../schemas/bsi/taxonomy/${documentId}.taxonomy.json`];
    reportUpstreamFailure(toUpstreamProblem('bsi-taxonomy', url, e), !!load);
    if (!load) throw e;
    logger.warn('BSI taxonomy: live file not usable, using the bundled copy', TAXONOMY_DECISION_IDS, {
      documentId,
      error: e instanceof Error ? e.message.slice(0, 200) : String(e),
    });
    return { taxonomy: parseFor(documentId, (await load()).default), source: 'bundled' };
  }
}
