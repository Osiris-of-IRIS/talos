// Starchart: catalogs and profiles as galaxies of controls, with the relationships within them and the ones
// mappings make between them. Read-only. Decision IDs: ADR-0075, ADR-0071, ADR-0073.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { downloadBlob } from '@/data/fileIo';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import type { Catalog } from '@/models/catalog';
import type { MappingCollection } from '@/models/mappingCollection';
import type { OscalArtifact } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { useToast } from '@/shared/toast';
import { buildStarGraph, defaultDocuments, LINK_KINDS, MAPPING_KINDS, type EdgeKind } from './graph';
import { layoutStars } from './layout';
import { readSelection, starchartPath } from './path';
import { Popover } from './Popover';
import { SourcePicker, type SourceOption } from './SourcePicker';
import { StarCanvas, type StarCanvasHandle } from './StarCanvas';
import { StarCard, Swatch } from './StarCard';
import { StarFinder } from './StarFinder';
import type { Hover } from './StarView';
import './starchart.css';

interface Workspace {
  index: CatalogIndex;
  catalogs: StoredArtifact<Catalog>[];
  profiles: StoredArtifact<Profile>[];
  mappings: StoredArtifact<MappingCollection>[];
}

function useWorkspace(): Workspace | null {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([
      ArtifactRepository.forType<Catalog>('catalog').getAll(),
      ArtifactRepository.forType<Profile>('profile').getAll(),
      ArtifactRepository.forType<MappingCollection>('mappingCollection').getAll(),
    ]).then(([catalogs, profiles, mappings]) => {
      if (active) setWorkspace({ index: buildWorkspaceIndex(catalogs, profiles), catalogs, profiles, mappings });
    });
    return () => {
      active = false;
    };
  }, []);
  return workspace;
}

const optionsOf = (records: StoredArtifact<OscalArtifact>[]): SourceOption[] =>
  records
    .map(({ uuid, artifact: { metadata } }) => ({
      uuid,
      title: metadata.title,
      ...(records.filter((r) => r.artifact.metadata.title === metadata.title).length > 1 ? { version: metadata.version } : {}),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

const toggled = (values: ReadonlySet<string>, value: string) =>
  values.has(value) ? [...values].filter((v) => v !== value) : [...values, value];

/** Where the card goes: beside the star and its name. */
function cardPlace({ x, y, side }: Hover, frame: HTMLElement | null): React.CSSProperties {
  const [width, height] = [frame?.clientWidth ?? 0, frame?.clientHeight ?? 0];
  const top = y < height / 2;
  const edge = Math.max(12, (top ? y : height - y) - 28);
  return {
    ...(side === 'right' ? { left: x + 62 } : { right: width - x + 62 }),
    ...(top ? { top: edge } : { bottom: edge }),
    maxHeight: Math.min(440, height - edge - 12),
  };
}

export function StarchartPage() {
  const { t, language } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const workspace = useWorkspace();
  const [help, setHelp] = useState(false);
  const [unrelated, setUnrelated] = useState(false);
  const [clustered, setClustered] = useState(true);
  const [kinds, setKinds] = useState<ReadonlySet<EdgeKind>>(() => new Set(MAPPING_KINDS));
  const [hover, setHover] = useState<Hover | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const canvas = useRef<StarCanvasHandle>(null);
  const frame = useRef<HTMLDivElement>(null);
  const helpId = useId();

  const selection = useMemo(() => readSelection(params), [params]);
  const chosen = useMemo(() => {
    if (!workspace) return null;
    const mappings = workspace.mappings.filter((m) => selection.mappings.includes(m.uuid));
    return { mappings, documents: new Set(selection.documents ?? defaultDocuments(workspace.index, mappings)) };
  }, [workspace, selection]);
  const chart = useMemo(() => {
    if (!workspace || !chosen) return null;
    const start = performance.now();
    const graph = buildStarGraph({ index: workspace.index, catalogs: workspace.catalogs, ...chosen, unrelated });
    const layout = layoutStars(graph);
    logger.info('Starchart built', ['ADR-0075'], {
      galaxies: graph.galaxies.length,
      stars: graph.stars.length,
      edges: graph.edges.length,
      notShown: graph.notShown,
      durationMs: Math.round(performance.now() - start),
    });
    return { graph, layout };
  }, [workspace, chosen, unrelated]);

  // Star numbers belong to one chart.
  const [chartSeen, setChartSeen] = useState(chart);
  if (chart !== chartSeen) {
    setChartSeen(chart);
    setHover(null);
    setPinned(null);
  }

  const captions = useMemo(
    () =>
      (chart?.graph.galaxies ?? []).map((g) =>
        [
          t(g.stars.length < g.total ? 'starchart_controls_part' : 'starchart_controls_count', {
            count: g.stars.length.toLocaleString(language),
            total: g.total.toLocaleString(language),
          }),
          ...(g.kind === 'unknown' ? [t('starchart_controls_known')] : []),
        ].join(' · '),
      ),
    // `t` changes with every render of its provider; the language says when the texts do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chart, language],
  );
  const options = useMemo(() => (chart ? { ...chart, clustered, kinds, captions } : null), [chart, clustered, kinds, captions]);
  const show = useCallback((star: number) => {
    setHover(null);
    setPinned(star);
    canvas.current?.show(star);
  }, []);

  const exportPng = async (background: 'transparent' | 'black') => {
    const start = performance.now();
    try {
      const blob = await canvas.current!.toPng(background);
      downloadBlob(blob, `starchart-${new Date().toISOString().slice(0, 10)}.png`);
      logger.info('Starchart exported', ['ADR-0075'], { background, bytes: blob.size, durationMs: Math.round(performance.now() - start) });
    } catch (error) {
      logger.error('Starchart could not be exported', ['ADR-0075'], { background, error: String(error) });
      showToast(t('starchart_export_failed'), 'error');
    }
  };

  if (!workspace || !chosen || !chart || !options) return <main>{t('common_loading')}</main>;
  const { graph } = chart;
  const present = (list: readonly EdgeKind[]) =>
    list.map((kind) => ({ kind, count: graph.edges.filter((e) => e.kind === kind).length })).filter((k) => k.count > 0);
  const mappingSet = new Set(chosen.mappings.map((m) => m.uuid));
  const select = (mappings: string[], documents?: string[]) => navigate(starchartPath(mappings, documents), { replace: true });
  const toggleDocument = (uuid: string) => select([...mappingSet], toggled(chosen.documents, uuid));
  // A mapping brings its documents along; one that is taken away leaves the documents as they are.
  const toggleMapping = (uuid: string) => {
    const mappings = toggled(mappingSet, uuid);
    const added = workspace.mappings.filter((m) => m.uuid === uuid && mappings.includes(uuid));
    select(mappings, [...new Set([...chosen.documents, ...defaultDocuments(workspace.index, added)])]);
  };
  const nothing = workspace.catalogs.length + workspace.profiles.length + workspace.mappings.length === 0;
  const spoken = hover?.star ?? pinned;
  const kindToggle = ({ kind, count }: { kind: EdgeKind; count: number }) => (
    <label key={kind} data-testid={`starchart-kind-${kind}`}>
      <input
        type="checkbox"
        checked={kinds.has(kind)}
        onChange={() => {
          const next = new Set(kinds);
          if (!next.delete(kind)) next.add(kind);
          setKinds(next);
        }}
      />
      <Swatch kind={kind} /> {t(`starchart_kind_${kind}`)} <small className="starchart-muted">{count.toLocaleString(language)}</small>
    </label>
  );

  return (
    <main className="starchart" data-testid="starchart" ref={frame}>
      <StarCanvas
        ref={canvas}
        options={options}
        pinned={pinned}
        onHover={setHover}
        onPick={setPinned}
        label={t('starchart_canvas', { stars: graph.stars.length, lines: graph.edges.length })}
        describedBy={helpId}
      />
      <p className="sr-only" role="status">
        {spoken !== null && `${graph.stars[spoken]!.name} ${graph.stars[spoken]!.title}`}
      </p>

      <header className="starchart-bar">
        <div className="starchart-heading">
          <Link to="/mappings">← {t('landing_feature_mappings')}</Link>
          <h1>{t('starchart_title')}</h1>
        </div>
        <SourcePicker
          groups={[
            { label: t('landing_feature_catalogs'), options: optionsOf(workspace.catalogs), chosen: chosen.documents, onToggle: toggleDocument },
            { label: t('landing_feature_profiles'), options: optionsOf(workspace.profiles), chosen: chosen.documents, onToggle: toggleDocument },
            { label: t('landing_feature_mappings'), options: optionsOf(workspace.mappings), chosen: mappingSet, onToggle: toggleMapping },
          ]}
        />
        {graph.stars.length > 0 && <StarFinder graph={graph} onShow={show} />}
        {graph.stars.length > 0 && (
          <Popover name="starchart-export" label={<>⭳ {t('starchart_export')}</>}>
            {(close) =>
              (['transparent', 'black'] as const).map((background) => (
                <button
                  key={background}
                  type="button"
                  className="starchart-choice"
                  data-testid={`starchart-export-${background}`}
                  onClick={() => {
                    close();
                    void exportPng(background);
                  }}
                >
                  {t(`starchart_export_${background}`)}
                </button>
              ))
            }
          </Popover>
        )}
      </header>

      {graph.stars.length === 0 && (
        <p className="starchart-empty starchart-panel" data-testid="starchart-empty">
          {t(nothing ? 'starchart_nothing_loaded' : mappingSet.size > 0 ? 'starchart_only_unrelated' : 'starchart_empty')}
        </p>
      )}

      {(graph.stars.length > 0 || mappingSet.size > 0) && (
        <section className="starchart-legend starchart-panel" aria-label={t('starchart_legend')} data-testid="starchart-legend">
          {present(MAPPING_KINDS).map(kindToggle)}
          {present(LINK_KINDS).map(kindToggle)}
          {graph.clusters.length > 0 && (
            <label data-testid="starchart-clusters">
              <input type="checkbox" checked={clustered} onChange={() => setClustered(!clustered)} />
              {t('starchart_clusters')}
            </label>
          )}
          <label data-testid="starchart-unrelated">
            <input type="checkbox" checked={unrelated} onChange={() => setUnrelated(!unrelated)} />
            {t('starchart_unrelated')}
          </label>
          {graph.notShown > 0 && (
            <small className="starchart-muted" data-testid="starchart-not-shown">
              ⚠️ {t('starchart_not_shown', { count: graph.notShown })}
            </small>
          )}
        </section>
      )}

      <div className="starchart-zoom">
        <button type="button" aria-label={t('starchart_help_toggle')} title={t('starchart_help_toggle')} aria-expanded={help} data-testid="starchart-help" onClick={() => setHelp(!help)}>
          ?
        </button>
        <button type="button" aria-label={t('starchart_zoom_in')} title={t('starchart_zoom_in')} onClick={() => canvas.current?.zoom(1.6)}>
          +
        </button>
        <button type="button" aria-label={t('starchart_zoom_out')} title={t('starchart_zoom_out')} onClick={() => canvas.current?.zoom(1 / 1.6)}>
          −
        </button>
        <button type="button" aria-label={t('starchart_fit')} title={t('starchart_fit')} data-testid="starchart-fit" onClick={() => canvas.current?.fit()}>
          ⤢
        </button>
        {document.fullscreenEnabled && (
          <button
            type="button"
            aria-label={t('starchart_fullscreen')}
            title={t('starchart_fullscreen')}
            data-testid="starchart-fullscreen"
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen())}
          >
            ⛶
          </button>
        )}
      </div>
      {/* Always there for the canvas' description; visible on request. */}
      <p id={helpId} className={help ? 'starchart-help starchart-panel' : 'sr-only'}>
        {t('starchart_help')}
      </p>

      {hover && hover.star !== pinned && (
        <aside className="starchart-card starchart-panel" style={cardPlace(hover, frame.current)} data-testid="starchart-card">
          <StarCard graph={graph} star={hover.star} />
        </aside>
      )}
      {pinned !== null && (
        <aside className="starchart-details starchart-panel" data-testid="starchart-details" key={pinned}>
          <button type="button" className="starchart-close" aria-label={t('starchart_close')} onClick={() => setPinned(null)}>
            ✕
          </button>
          <StarCard graph={graph} star={pinned} onShow={show} />
        </aside>
      )}
    </main>
  );
}
