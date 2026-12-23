// The drawing of the organization (ADR-0091): buildings as temples, rooms in them, systems in rooms, applications on systems. It is
// made of ordinary elements, so it reads, tabs and wraps like a page. Decision IDs: ADR-0091, ADR-0020.
import { memo, useState } from 'react';
import type { SspPosture } from '@/features/dashboard/posture';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { sumOf, type Architecture, type TreeNode } from './model';
import { KIND_ICON, shareOf, type Light, type View } from './state';

export interface DrawingContext {
  architecture: Architecture;
  states: ReadonlyMap<string, SspPosture>;
  view: View;
  lightOf: (id: string) => Light;
  onChoose: (id: string) => void;
}

/** Applications shown on a system before "more". */
const SHOWN = 5;

function Share({ value }: { value: number | null }) {
  return (
    <svg className="arch-share" viewBox="0 0 36 36" aria-hidden="true">
      <circle className={value === null ? 'arch-share-none' : 'arch-share-rest'} cx="18" cy="18" r="14" pathLength="100" />
      {value !== null && value > 0 && <circle className="arch-share-done" cx="18" cy="18" r="14" pathLength="100" strokeDasharray={`${value} 100`} />}
    </svg>
  );
}

/** The state in words, for the eye and as part of the spoken name. */
function useStateText(view: View) {
  const { t } = useI18n();
  return (s: { open: number; overdue: number } & Parameters<typeof shareOf>[1] | undefined) => {
    if (!s) return { short: '', spoken: t('arch_no_ssp') };
    if (view === 'open') {
      const spoken = s.overdue > 0 ? t('arch_open_overdue', { open: s.open, overdue: s.overdue }) : t('arch_open_count', { open: s.open });
      return { short: String(s.open), spoken };
    }
    const share = shareOf(view, s);
    return share === null ? { short: '–', spoken: t('arch_nothing_required') } : { short: `${share} %`, spoken: t(`arch_share_${view}`, { share }) };
  };
}

function AssetButton({ id, c }: { id: string; c: DrawingContext }) {
  const node = c.architecture.nodes.get(id)!;
  const state = c.states.get(id);
  const text = useStateText(c.view)(state);
  return (
    <button
      type="button"
      className="arch-asset"
      data-testid="arch-asset"
      data-asset={id}
      data-state={c.lightOf(id)}
      data-overdue={c.view === 'open' && (state?.overdue ?? 0) > 0}
      aria-pressed={c.lightOf(id) === 'chosen'}
      aria-label={`${node.asset.name}, ${text.spoken}`}
      onClick={() => c.onChoose(id)}
    >
      <Icon name={KIND_ICON[node.kind]} />
      <span className="arch-name">{node.asset.name}</span>
      {c.view !== 'open' && <Share value={state ? shareOf(c.view, state) : null} />}
      {text.short && (
        <span className="arch-value">
          {c.view === 'open' && (state?.overdue ?? 0) > 0 && <Icon name="overdue" />} {text.short}
        </span>
      )}
    </button>
  );
}

/** A system, service or group of people with what runs on it. */
function Tile({ node, c }: { node: TreeNode; c: DrawingContext }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const tiles = node.children.filter((n) => n.children.length > 0);
  const single = node.children.filter((n) => n.children.length === 0);
  // What is lit is never hidden behind "more".
  const important = (n: TreeNode) => ['chosen', 'dependent', 'connected', 'found'].includes(c.lightOf(n.id));
  const shown = all ? single : single.filter((n, i) => i < SHOWN || important(n));
  const hidden = single.length - shown.length;
  return (
    <div className="arch-tile" data-testid="arch-tile">
      <AssetButton id={node.id} c={c} />
      {node.children.length > 0 && (
        <div className="arch-inside">
          {tiles.map((n) => (
            <Tile key={n.id} node={n} c={c} />
          ))}
          {shown.map((n) => (
            <AssetButton key={n.id} id={n.id} c={c} />
          ))}
          {(hidden > 0 || all) && (
            <button type="button" className="arch-more" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t('arch_less') : t('arch_more', { count: hidden })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PlaceHeading({ node, c, level }: { node: TreeNode; c: DrawingContext; level: 2 | 3 }) {
  const { t } = useI18n();
  const Heading = `h${level}` as const;
  const known = c.architecture.nodes.has(node.id);
  const sum = sumOf(node, c.states);
  const text = useStateText(c.view)(sum.planned > 0 ? sum : undefined);
  return (
    <header className="arch-heading">
      <Heading>
        {known ? (
          <button type="button" className="arch-place" data-testid="arch-asset" data-asset={node.id} data-state={c.lightOf(node.id)} aria-pressed={c.lightOf(node.id) === 'chosen'} onClick={() => c.onChoose(node.id)}>
            {level === 3 && <Icon name={KIND_ICON.site} />}
            {node.title}
          </button>
        ) : (
          node.title
        )}
      </Heading>
      <p>
        {sum.planned > 0 && `${text.spoken} · `}
        {t('arch_planned', { planned: sum.planned, assets: sum.assets })}
      </p>
    </header>
  );
}

function Contents({ nodes, c }: { nodes: readonly TreeNode[]; c: DrawingContext }) {
  return (
    <div className="arch-tiles">
      {nodes.map((n) => (
        <Tile key={n.id} node={n} c={c} />
      ))}
    </div>
  );
}

function Room({ node, c }: { node: TreeNode; c: DrawingContext }) {
  const isPlace = (n: TreeNode) => c.architecture.nodes.get(n.id)?.kind === 'site';
  return (
    <section className="arch-room" data-state={c.lightOf(node.id)}>
      <PlaceHeading node={node} c={c} level={3} />
      <Contents nodes={node.children.filter((n) => !isPlace(n))} c={c} />
      {node.children.filter(isPlace).map((n) => (
        <Room key={n.id} node={n} c={c} />
      ))}
    </section>
  );
}

export const Drawing = memo(function Drawing({ c }: { c: DrawingContext }) {
  const { t } = useI18n();
  const isPlace = (n: TreeNode) => c.architecture.nodes.get(n.id)?.kind === 'site';
  return (
    <>
      {c.architecture.elsewhere.length > 0 && (
        <div className="arch-elsewhere">
          {c.architecture.elsewhere.map(({ kind, nodes }) => (
            <section key={kind} data-testid="arch-elsewhere" data-kind={kind}>
              <h2>
                <Icon name={KIND_ICON[kind]} /> {t(`arch_kind_${kind}`)}
              </h2>
              <Contents nodes={nodes} c={c} />
            </section>
          ))}
        </div>
      )}
      <div className="arch-sites">
        {c.architecture.sites.map((site) => {
          const rooms = site.children.filter(isPlace);
          const rest = site.children.filter((n) => !isPlace(n));
          return (
            <section key={site.id} className="arch-site" data-testid="arch-site">
              <PlaceHeading node={site} c={c} level={2} />
              <div className="arch-rooms">
                {rooms.map((room) => (
                  <Room key={room.id} node={room} c={c} />
                ))}
                {rest.length > 0 && (
                  <div className="arch-room arch-room--open">
                    <Contents nodes={rest} c={c} />
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
});
