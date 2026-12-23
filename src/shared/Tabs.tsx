// Generic accessible tabs with a deep-linkable `?tab=` search parameter. WAI-ARIA tabs pattern
// (automatic activation): tablist/tab/tabpanel roles, aria-selected/aria-controls, roving tabIndex,
// ←/→ (wrapping), Home, End. A panel mounts when first opened and then stays mounted, hidden, so
// unopened tabs cost nothing and visited ones keep their state. Decision IDs: ADR-0047, ADR-0011, ADR-0012.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { logger } from './logger';
import { useTabStrip } from './useTabStrip';
import './tabs.css';

export interface TabItem {
  /** Stable id, used in the URL (`?tab=<id>`) and in `data-testid="tab-<id>"`. */
  id: string;
  label: ReactNode;
  /** Shown as " (n)" after the label for tabs that hold a list. */
  count?: number;
  render: () => ReactNode;
}

interface TabsProps {
  tabs: TabItem[];
  ariaLabel: string;
  /** Opens when the URL names no (or an unknown) tab; defaults to the first tab. */
  defaultTabId?: string;
  /** ADR-0010 domain accent of the selected tab (`catalog`, `profile`, `implementation`). */
  accent?: string;
  /** Search parameter holding the open tab. */
  param?: string;
}

export function Tabs({ tabs, ariaLabel, defaultTabId, accent, param = 'tab' }: TabsProps) {
  const baseId = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const fallback = defaultTabId ?? tabs[0]?.id ?? '';
  const requested = searchParams.get(param);
  const known = requested !== null && tabs.some((t) => t.id === requested);
  const active = known ? requested : fallback;
  const [visited, setVisited] = useState<Set<string>>(() => new Set([active]));
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const warned = useRef<string | null>(null);
  const strip = useTabStrip(active);

  useEffect(() => {
    if (!visited.has(active)) setVisited((v) => new Set(v).add(active));
  }, [active, visited]);

  useEffect(() => {
    if (requested !== null && !known && warned.current !== requested) {
      warned.current = requested;
      logger.warn('Unknown tab in URL, opening the default tab', ['ADR-0047'], {
        event: 'tab_unknown',
        component: 'Tabs',
        requested,
        fallback,
      });
    }
  }, [requested, known, fallback]);

  function select(id: string, focus = false) {
    if (id !== active) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (id === fallback) next.delete(param);
        else next.set(param, id);
        return next;
      });
    }
    if (focus) tabRefs.current.get(id)?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    let target: number | null = null;
    if (e.key === 'ArrowRight') target = index === last ? 0 : index + 1;
    else if (e.key === 'ArrowLeft') target = index === 0 ? last : index - 1;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = last;
    if (target === null) return;
    e.preventDefault();
    select(tabs[target]!.id, true);
  }

  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = (id: string) => `${baseId}-panel-${id}`;

  return (
    <div className="tabs" data-accent={accent}>
      <div ref={strip} role="tablist" aria-label={ariaLabel} className="tabs-list">
        {tabs.map((t, i) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                if (el) tabRefs.current.set(t.id, el);
                else tabRefs.current.delete(t.id);
              }}
              type="button"
              role="tab"
              id={tabId(t.id)}
              aria-selected={selected}
              aria-controls={panelId(t.id)}
              tabIndex={selected ? 0 : -1}
              className="tabs-tab"
              data-testid={`tab-${t.id}`}
              onClick={() => select(t.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {t.label}
              {t.count !== undefined && <span className="tabs-count"> ({t.count})</span>}
            </button>
          );
        })}
      </div>
      {tabs.map((t) =>
        t.id === active || visited.has(t.id) ? (
          <div
            key={t.id}
            role="tabpanel"
            id={panelId(t.id)}
            aria-labelledby={tabId(t.id)}
            hidden={t.id !== active}
            tabIndex={0}
            className="tabs-panel"
            data-testid={`tabpanel-${t.id}`}
          >
            {t.render()}
          </div>
        ) : null,
      )}
    </div>
  );
}
