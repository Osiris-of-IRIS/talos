// Search in the FAQ (ADR-0093): every word has to be in the question, the answer or the further words. Decision IDs: ADR-0093.
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase();

/** Those of `ids` that match, the ones whose question has every word first; otherwise in their order. */
export function matchingIds(ids: readonly string[], texts: Record<string, string>, query: string): string[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const has = (id: string, parts: string[]) => {
    const text = plain(parts.map((p) => texts[`${id}.${p}`] ?? '').join(' '));
    return words.every((w) => text.includes(w));
  };
  const found = ids.filter((id) => has(id, ['q', 'a', 'words']));
  return [...found.filter((id) => has(id, ['q'])), ...found.filter((id) => !has(id, ['q']))];
}
