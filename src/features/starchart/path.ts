/** The address of a starchart: the selection is in it, so it can be bookmarked (ADR-0075 §1). */
export interface StarchartSelection {
  mappings: string[];
  /** Absent: what the mappings name. */
  documents?: string[];
}

const list = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

export function starchartPath(mappings: readonly string[], documents?: readonly string[]): string {
  const params = new URLSearchParams();
  if (mappings.length > 0) params.set('mappings', mappings.join(','));
  if (documents) params.set('docs', documents.join(','));
  const query = params.toString();
  return `/starchart${query ? `?${query}` : ''}`;
}

export function readSelection(params: URLSearchParams): StarchartSelection {
  return {
    mappings: list(params.get('mappings')),
    ...(params.has('docs') ? { documents: list(params.get('docs')) } : {}),
  };
}

/** The page the chart was opened from, kept in the history entry (ADR-0080 §4). */
export interface StarchartOrigin {
  path: string;
  title: string;
}

/** History state can hold anything, also of an older release. */
export function readOrigin(state: unknown): StarchartOrigin | null {
  const origin = (state as { origin?: Partial<StarchartOrigin> } | null)?.origin;
  return typeof origin?.path === 'string' && origin.path.startsWith('/') && typeof origin.title === 'string' ? { path: origin.path, title: origin.title } : null;
}
