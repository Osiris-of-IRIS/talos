/**
 * Search, filters and order of the BSI library page (ADR-0065 §1, §3). Pure; linear in entries × words.
 * Decision IDs: ADR-0065, ADR-0112.
 */
import { publisherOf, type LibraryManifestEntry } from '@/data/libraryManifest';

/** BSI's Grundschutz++ (its resolved catalog and its profile share the id). */
export const GRUNDSCHUTZ_DOCUMENT_ID = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';

/** Library path → the document's remarks (`library-remarks.json`). */
export type LibraryRemarks = Readonly<Record<string, string>>;

export interface LibraryFilters {
  query: string;
  /** Empty sets do not filter. */
  publishers: ReadonlySet<string>;
  categories: ReadonlySet<string>;
  keywords: ReadonlySet<string>;
  targetGroups: ReadonlySet<string>;
  norms: ReadonlySet<string>;
}

const CATEGORY_ORDER = ['Anwenderkatalog', 'Komponente'];
const categoryRank = (e: LibraryManifestEntry) => {
  const i = CATEGORY_ORDER.indexOf(e.category);
  return i < 0 ? CATEGORY_ORDER.length : i;
};
const isPinned = (e: LibraryManifestEntry) =>
  e.artifactType === 'catalog' && !!e.documentIds?.includes(GRUNDSCHUTZ_DOCUMENT_ID);

/** Grundschutz++ catalog, then rank, then user catalogs, component-definitions, the rest, each by title. */
export function sortLibrary(entries: readonly LibraryManifestEntry[]): LibraryManifestEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(isPinned(b)) - Number(isPinned(a)) ||
      (b.rank ?? 0) - (a.rank ?? 0) ||
      categoryRank(a) - categoryRank(b) ||
      a.title.localeCompare(b.title),
  );
}

const wordsOf = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/** What the search looks in besides the remarks. */
const fieldsOf = (e: LibraryManifestEntry): string =>
  [e.title, e.documentTitle, publisherOf(e), ...(e.keywords ?? []), ...(e.targetGroups ?? []), ...(e.norms ?? [])].join('\n').toLowerCase();

const matchesAny = (selected: ReadonlySet<string>, values: readonly string[] | undefined): boolean =>
  selected.size === 0 || (values ?? []).some((v) => selected.has(v));

export function filterLibrary(
  entries: readonly LibraryManifestEntry[],
  filters: LibraryFilters,
  remarks: LibraryRemarks,
): { visible: LibraryManifestEntry[]; /** Matches only the type filter hides. */ otherTypes: number; /** Matches of publishers that are not selected (ADR-0112). */ otherPublishers: number } {
  const words = wordsOf(filters.query);
  const matching = entries.filter((e) => {
    const text = `${fieldsOf(e)}\n${(remarks[e.path] ?? '').toLowerCase()}`;
    return (
      words.every((w) => text.includes(w)) &&
      matchesAny(filters.keywords, e.keywords) &&
      matchesAny(filters.targetGroups, e.targetGroups) &&
      matchesAny(filters.norms, e.norms)
    );
  });
  const published = matching.filter((e) => matchesAny(filters.publishers, [publisherOf(e)]));
  const visible = published.filter((e) => matchesAny(filters.categories, [e.category]));
  return { visible, otherTypes: published.length - visible.length, otherPublishers: matching.length - published.length };
}

/** Each value `of` gives, once, sorted: the options of one filter. */
export function facetValues(
  entries: readonly LibraryManifestEntry[],
  of: (e: LibraryManifestEntry) => readonly string[] | undefined,
): string[] {
  return [...new Set(entries.flatMap((e) => of(e) ?? []))].sort((a, b) => a.localeCompare(b));
}

const EXCERPT_RADIUS = 70;

/** The passage of the remarks holding the first word found nowhere else, or undefined. */
export function remarksExcerpt(entry: LibraryManifestEntry, remarks: string | undefined, query: string): string | undefined {
  if (!remarks) return undefined;
  const fields = fieldsOf(entry);
  const text = remarks.replace(/\s+/g, ' ');
  for (const word of wordsOf(query)) {
    if (fields.includes(word)) continue;
    const at = text.toLowerCase().indexOf(word);
    if (at < 0) continue;
    const from = Math.max(0, at - EXCERPT_RADIUS);
    const to = Math.min(text.length, at + word.length + EXCERPT_RADIUS);
    return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
  }
  return undefined;
}
