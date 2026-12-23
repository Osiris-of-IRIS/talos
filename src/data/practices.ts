// Which of BSI's practices a group is. The list is part of the generated library index, so it works offline.
// Decision IDs: ADR-0080, ADR-0039.
import libraryIndex from './library-index.json';
import type { CatalogGroup } from '@/models/catalog';
import type { PracticeFocus } from '@/models/practice';

const PRACTICES = new Map(Object.entries(libraryIndex.practices as Record<string, PracticeFocus>));

/** What the practice is about, found by the group's id or `alt-identifier`; undefined if it is none. */
export function practiceFocus(group: CatalogGroup): PracticeFocus | undefined {
  const alt = group.props?.find((p) => p.name === 'alt-identifier')?.value;
  const keys = [group.id?.replace(/^_/, ''), alt].map((k) => k?.trim().toLowerCase() ?? '');
  return keys.map((k) => PRACTICES.get(k)).find((f) => f !== undefined);
}
