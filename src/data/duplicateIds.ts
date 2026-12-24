/**
 * Ids that occur twice in a document (ADR-0088). OSCAL wants them unique, but a JSON schema cannot say so; a reference to one of
 * them is ambiguous. Resolved catalogs may repeat ids (PO, 2026-12-23); the caller leaves them out. Reads the export document (wire form). O(size of the document). Pure.
 * Decision IDs: ADR-0088, ADR-0040.
 */
import type { TalosRuleFinding } from './talosRules';

/** Lists whose entries are defined by an `id` that is unique in the document. Elsewhere (`system-ids`) an `id` may repeat. */
const LISTS_WITH_IDS = /^(groups|controls|params|parts|roles)$/;

interface Seen {
  count: number;
  /** Of the second place. */
  pointer?: string;
}

export function duplicateIdFindings(doc: unknown): TalosRuleFinding[] {
  const uuids = new Map<string, Seen>();
  const ids = new Map<string, Seen>();
  const note = (seen: Map<string, Seen>, id: string, pointer: () => string) => {
    const before = seen.get(id);
    if (!before) return void seen.set(id, { count: 1 });
    before.count++;
    before.pointer ??= pointer();
  };
  const visit = (node: unknown, path: readonly (string | number)[], list: string | undefined): void => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((item, i) => visit(item, [...path, i], list));
    const { uuid, id } = node as { uuid?: unknown; id?: unknown };
    if (typeof uuid === 'string' && uuid) note(uuids, uuid.toLowerCase(), () => pointerOf([...path, 'uuid']));
    if (list && LISTS_WITH_IDS.test(list) && typeof id === 'string' && id) note(ids, id, () => pointerOf([...path, 'id']));
    for (const [key, value] of Object.entries(node)) if (typeof value === 'object') visit(value, [...path, key], key);
  };
  visit(doc, [], undefined);
  const findings = (seen: Map<string, Seen>, code: 'uuid-duplicate' | 'id-duplicate') =>
    [...seen].flatMap(([id, { count, pointer }]): TalosRuleFinding[] =>
      pointer ? [{ pointer, code, params: { id, count: String(count) }, severity: 'warning' }] : [],
    );
  return [...findings(uuids, 'uuid-duplicate'), ...findings(ids, 'id-duplicate')];
}

const pointerOf = (path: readonly (string | number)[]) => path.map((s) => `/${String(s).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
