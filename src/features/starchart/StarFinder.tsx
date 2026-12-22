// Finds a control in the starchart by its name or title and leads to its star. Decision IDs: ADR-0075 §5.
import { useMemo, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import type { StarGraph } from './graph';
import '@/shared/popover.css';

const LIMIT = 8;

/** Names that start with the text first, then names and titles that contain it. */
export function findStars(graph: StarGraph, query: string): number[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const rank = (i: number) => {
    const { name, title } = graph.stars[i]!;
    const at = name.toLowerCase();
    return at === needle ? 0 : at.startsWith(needle) ? 1 : at.includes(needle) ? 2 : title.toLowerCase().includes(needle) ? 3 : 4;
  };
  return graph.stars
    .map((_, i) => ({ i, rank: rank(i) }))
    .filter((s) => s.rank < 4)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .slice(0, LIMIT)
    .map((s) => s.i);
}

export function StarFinder({ graph, onShow }: { graph: StarGraph; onShow: (star: number) => void }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const found = useMemo(() => findStars(graph, query), [graph, query]);
  const hidden = graph.galaxies.some((g) => g.stars.length < g.total);
  const choose = (star: number) => {
    setQuery('');
    onShow(star);
  };
  return (
    <form
      className="starchart-finder"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (found.length > 0) choose(found[0]!);
      }}
      onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
    >
      <input
        type="search"
        placeholder={t('starchart_find')}
        aria-label={t('starchart_find')}
        data-testid="starchart-find"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && (
        <ul className="popover floating-panel">
          {found.length === 0 && (
            <li className="starchart-muted" data-testid="starchart-find-none">
              {t('starchart_find_none')} {hidden && t('starchart_find_hidden')}
            </li>
          )}
          {found.map((s) => (
            <li key={s}>
              <button type="button" data-testid="starchart-found" onClick={() => choose(s)}>
                <strong>{graph.stars[s]!.name}</strong> {graph.stars[s]!.title}
                {graph.galaxies.length > 1 && <small className="starchart-muted"> {graph.galaxies[graph.stars[s]!.galaxy]!.title}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
