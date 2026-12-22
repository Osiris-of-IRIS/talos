/**
 * BSI's taxonomy mapping of a catalog (ADR-0070): which paths of its three-level taxonomy the catalog and
 * its top-level groups belong to. BSI maps no single controls. Pure; reads an external file, so everything
 * it does not understand is skipped, and a file of another format is refused.
 */
import type { CatalogGroup } from './catalog';

const LEVEL_KEYS = ['Taxonomy-L1', 'Taxonomy-L2', 'Taxonomy-L3'] as const;
export const TAXONOMY_LEVELS = LEVEL_KEYS.length;

/** One to three names, most general first. */
export type TaxonomyPath = readonly string[];

export interface TaxonomyGroup {
  id?: string;
  /** The group's `alt-identifier`. */
  uuid?: string;
  paths: TaxonomyPath[];
}

export interface Taxonomy {
  /** The document-ids of the catalog the mapping is for. */
  documentIds: string[];
  catalogPaths: TaxonomyPath[];
  groups: TaxonomyGroup[];
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const listOf = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObject) : []);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function parsePath(raw: Raw): TaxonomyPath {
  const names = LEVEL_KEYS.map((key) => text(raw[key]));
  const end = names.indexOf(undefined);
  return (end < 0 ? names : names.slice(0, end)) as string[];
}

const pathKey = (path: TaxonomyPath) => JSON.stringify(path);

function parsePaths(raw: Raw): TaxonomyPath[] {
  const paths = listOf(raw.paths).map(parsePath).filter((p) => p.length > 0);
  return [...new Map(paths.map((p) => [pathKey(p), p])).values()];
}

/** @throws when the file is no taxonomy mapping TALOS can read, or maps nothing. */
export function parseTaxonomy(raw: unknown): Taxonomy {
  if (!isObject(raw) || !isObject(raw.artifact) || !Array.isArray(raw.mappings)) throw new Error('Not a BSI taxonomy mapping.');
  const version = String(raw['schema-version']);
  if (!version.startsWith('2.')) throw new Error(`Unsupported taxonomy mapping version ${version}.`);
  const mappings = listOf(raw.mappings);
  const groups = mappings
    .filter((m) => m.type === 'group' && (text(m.id) ?? text(m.uuid)))
    .map((m): TaxonomyGroup => {
      const id = text(m.id);
      const uuid = text(m.uuid);
      return { ...(id ? { id } : {}), ...(uuid ? { uuid } : {}), paths: parsePaths(m) };
    })
    .filter((g) => g.paths.length > 0);
  const catalogPaths = mappings.filter((m) => m.type === 'artifact').flatMap(parsePaths);
  if (groups.length + catalogPaths.length === 0) throw new Error('The taxonomy mapping maps nothing.');
  return {
    documentIds: listOf(raw.artifact['document-ids']).map((d) => text(d.identifier)?.toLowerCase()).filter((d) => d !== undefined),
    catalogPaths,
    groups,
  };
}

/** The paths of one of the catalog's groups, by id, else by alt-identifier; undefined when BSI has not mapped it. */
export function groupPaths(taxonomy: Taxonomy, group: CatalogGroup): TaxonomyPath[] | undefined {
  const byId = group.id ? taxonomy.groups.find((g) => g.id === group.id) : undefined;
  if (byId) return byId.paths;
  const alt = group.props?.find((p) => p.name === 'alt-identifier')?.value.trim().toLowerCase();
  return alt ? taxonomy.groups.find((g) => g.uuid?.toLowerCase() === alt)?.paths : undefined;
}

const startsWith = (path: TaxonomyPath, chosen: readonly string[]) => chosen.every((name, i) => path[i] === name);

/** True when one path starts with every chosen level; nothing chosen matches everything. */
export function matchesTaxonomy(paths: readonly TaxonomyPath[] | undefined, chosen: readonly string[]): boolean {
  return chosen.length === 0 || !!paths?.some((p) => startsWith(p, chosen));
}

/** The names of the level below `chosen`, each once, sorted. */
export function levelOptions(paths: readonly TaxonomyPath[], chosen: readonly string[]): string[] {
  const names = paths.filter((p) => startsWith(p, chosen)).map((p) => p[chosen.length]);
  return [...new Set(names.filter((n) => n !== undefined))].sort((a, b) => a.localeCompare(b));
}
