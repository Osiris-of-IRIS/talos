// The architecture of the organization and its state (ADR-0091): places, systems, applications, the network between them, people
// and data. The chosen asset is in the address. Decision IDs: ADR-0091, ADR-0076, ADR-0034.
import { errorMessage } from '@/shared/messages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { kindResolver } from '@/data/assetKinds';
import { useAssetsStore } from '@/features/assets/store';
import { sspPostures } from '@/features/dashboard/posture';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import type { Asset } from '@/models/asset';
import { useI18n } from '@/shared/i18n';
import { Field } from '@/shared/form/Field';
import { Icon } from '@/shared/icon/Icon';
import { useToast } from '@/shared/toast';
import { AssetPanel } from './AssetPanel';
import { Connections } from './Connections';
import { Drawing, type DrawingContext } from './Drawing';
import { buildArchitecture, dependentsOf, sspOfAssets } from './model';
import { VIEWS, type Light, type View } from './state';
import './architecture.css';

const NONE: ReadonlySet<string> = new Set();

export function ArchitecturePage() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const { assets, assetTypes, load, saveAssets } = useAssetsStore();
  const { ready, ssps, coverage, assessment } = useDashboardData();
  const [assetsReady, setAssetsReady] = useState(false);
  const [search, setSearch] = useSearchParams();
  const [view, setView] = useState<View>('implementation');
  const [network, setNetwork] = useState(true);
  const [words, setWords] = useState('');
  const [data, setData] = useState('');
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void load().then(() => active && setAssetsReady(true));
    return () => {
      active = false;
    };
  }, [load]);

  const architecture = useMemo(() => buildArchitecture(assets, kindResolver(assetTypes)), [assets, assetTypes]);
  const states = useMemo(() => sspOfAssets(ssps, sspPostures(ssps, coverage, assessment)), [ssps, coverage, assessment]);
  const wanted = search.get('asset');
  const chosen = wanted && architecture.nodes.has(wanted) ? wanted : null;
  const dependents = useMemo(() => (chosen ? dependentsOf(architecture, chosen) : NONE), [architecture, chosen]);
  const informationTypes = useMemo(() => [...new Set([...architecture.nodes.values()].flatMap((n) => n.informationTypes))].sort((a, b) => a.localeCompare(b)), [architecture]);
  const found = useMemo(() => {
    const text = words.trim().toLowerCase();
    if (!text && !data) return null;
    const matches = [...architecture.nodes].filter(([id, n]) => (!text || `${n.asset.name} ${id}`.toLowerCase().includes(text)) && (!data || n.informationTypes.includes(data)));
    return new Set(matches.map(([id]) => id));
  }, [architecture, words, data]);

  const choose = useCallback((id: string | null) => setSearch(id ? { asset: id } : {}), [setSearch]);
  useEffect(() => {
    if (!chosen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && choose(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chosen, choose]);

  // Chosen in the panel or by a link, it may be anywhere on the page.
  const shown = ready && assetsReady;
  useEffect(() => {
    const places = chosen && shown ? [...(area.current?.querySelectorAll('[data-state="chosen"]') ?? [])] : [];
    const visible = places.some((e) => {
      const { top, bottom } = e.getBoundingClientRect();
      return top > 60 && bottom < window.innerHeight * 0.45;
    });
    if (!visible) places[0]?.scrollIntoView?.({ block: 'start' });
  }, [chosen, shown]);

  const context = useMemo((): DrawingContext => {
    const connected = new Set(chosen ? architecture.nodes.get(chosen)!.connectedTo : []);
    const lightOf = (id: string): Light => {
      if (id === chosen) return 'chosen';
      if (found) return found.has(id) ? 'found' : 'dim';
      if (!chosen) return 'plain';
      return dependents.has(id) ? 'dependent' : connected.has(id) ? 'connected' : 'dim';
    };
    return { architecture, states, view, lightOf, onChoose: (id) => choose(id === chosen ? null : id) };
  }, [architecture, states, view, chosen, dependents, found, choose]);

  async function save(changed: Asset[]) {
    try {
      await saveAssets(changed);
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
      throw e;
    }
  }

  return (
    <main data-testid="architecture-page" className="architecture">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="architecture" /> {t('landing_feature_architecture')}
      </h1>
      <p>{t('arch_intro')}</p>
      {!shown ? (
        <p>{t('common_loading')}</p>
      ) : assets.length === 0 ? (
        <p data-testid="architecture-empty">
          <Icon name="empty" /> {t('arch_empty')} <Link to="/assets">{t('landing_feature_assets')}</Link>
        </p>
      ) : (
        <>
          <div className="arch-controls">
            <div className="choices" role="radiogroup" aria-label={t('arch_view_label')}>
              {VIEWS.map((v) => (
                <label key={v}>
                  <input type="radio" name="arch-view" data-testid={`arch-view-${v}`} checked={view === v} onChange={() => setView(v)} /> {t(`arch_view_${v}`)}
                </label>
              ))}
              <label>
                <input type="checkbox" data-testid="arch-network" checked={network} onChange={(e) => setNetwork(e.target.checked)} /> {t('arch_show_network')}
              </label>
            </div>
            <div className="fields fields--bar">
              <Field label={t('arch_search_label')}>
                <input type="search" data-testid="arch-search" value={words} onChange={(e) => setWords(e.target.value)} />
              </Field>
              <Field label={t('arch_data_label')}>
                <select data-testid="arch-data" value={data} onChange={(e) => setData(e.target.value)}>
                  <option value="">{t('arch_data_all')}</option>
                  {informationTypes.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              {found && (
                <p role="status" data-testid="arch-found">
                  {t('arch_found', { count: found.size })}
                </p>
              )}
            </div>
          </div>
          <div className={chosen ? 'arch-stage arch-stage--chosen' : 'arch-stage'}>
            <div ref={area} className="arch-drawing" data-testid="architecture-drawing">
              <Drawing c={context} />
              {network && <Connections connections={architecture.connections} chosen={chosen} redraw={context} />}
            </div>
            {chosen && (
              <AssetPanel key={chosen} id={chosen} architecture={architecture} types={assetTypes} state={states.get(chosen)} dependents={dependents} onChoose={choose} onSave={save} />
            )}
          </div>
        </>
      )}
    </main>
  );
}
