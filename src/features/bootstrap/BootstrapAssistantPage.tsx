// SSP Bootstrap Assistant: generate/update SSPs from an uploaded asset list. Decision IDs: ADR-0026, ADR-0006.
import { useCallback, useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { loadTargetObjectCategories } from '@/data/targetObjectCategoryLoader';
import { upstreamErrorMessage, upstreamWarningMessage } from '@/shared/upstreamMessages';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { generateNist } from './generateNist';
import { generateBsi } from './generateBsi';
import { generateSingleSystem, type SingleSystemSource } from './generateSingleSystem';
import { applyBootstrapPlans, type ApplyResult } from './applyPlans';
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';

const ISMS_SYSTEM_NAME = 'ISMS';

type Methodology = 'nist' | 'bsi' | 'single-system';

/** State of the BSI target-object-category hierarchy NIST/BSI-style generation needs (ADR-0026). */
type CategoryState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; error: unknown };

export function BootstrapAssistantPage() {
  const { t } = useI18n();
  // `t` is not memoized (I18nProvider): read it via a ref so the one-shot namespace load
  // effect below does not re-fire on every render (ADR-0039 localized upstream errors).
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const { assets, assetTypes, loading: assetsLoading, load: loadAssets } = useAssetsStore();
  const { items: catalogs, loading: catalogsLoading, load: loadCatalogs } = useCatalogsStore();
  const profiles = useWorkspaceProfiles();
  const [categoryRows, setCategoryRows] = useState<TargetObjectCategory[]>([]);
  // Generate (NIST/BSI-style) waits for the hierarchy: generating without it skipped every asset
  // and reported every catalog category as unknown (todo.md follow-up of #4).
  const [categoryState, setCategoryState] = useState<CategoryState>({ status: 'loading' });
  const [catalogUuid, setCatalogUuid] = useState('');
  const [methodology, setMethodology] = useState<Methodology>('nist');
  const [singleAssetId, setSingleAssetId] = useState('');
  const [singleSourceUuid, setSingleSourceUuid] = useState('');
  const [generating, setGenerating] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [result, setResult] = useState<ApplyResult | null>(null);
  // Compliance gate (ADR-0040, G8): the baseline (catalog, or catalog/profile for single-system)
  // must be OSCAL-compliant. Bootstrap *output* is not gated: generated SSPs are drafts, flagged.
  const catalogGate = useGatedSelection(catalogs, catalogUuid, 'bootstrap-baseline');
  const singleSourceGate = useGatedSelection([...catalogs, ...profiles], singleSourceUuid, 'bootstrap-baseline');
  const baselineGate = methodology === 'single-system' ? singleSourceGate : catalogGate;

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadCategories = useCallback(() => {
    setCategoryState({ status: 'loading' });
    void loadTargetObjectCategories()
      .then((loaded) => {
        if (!mounted.current) return;
        setCategoryRows(loaded.rows);
        setCategoryState({ status: 'ready' });
        const warning = upstreamWarningMessage(tRef.current, loaded);
        if (warning) showToast(warning, 'warning');
      })
      .catch((e: unknown) => {
        if (!mounted.current) return;
        setCategoryState({ status: 'error', error: e });
        showToast(upstreamErrorMessage(tRef.current, e), 'error');
      });
  }, [showToast]);

  useEffect(() => {
    void loadAssets();
    void loadCatalogs();
    loadCategories();
  }, [loadAssets, loadCatalogs, loadCategories]);

  function resolveSingleSystemSource(): SingleSystemSource | undefined {
    const catalogRecord = catalogs.find((c) => c.uuid === singleSourceUuid);
    if (catalogRecord) return { type: 'catalog', catalog: catalogRecord.artifact };
    const profileRecord = profiles.find((p) => p.uuid === singleSourceUuid);
    if (profileRecord) return { type: 'profile', profile: profileRecord.artifact };
    return undefined;
  }

  async function onGenerate() {
    setResult(null);
    if (!baselineGate.usable) return;

    if (methodology === 'single-system') {
      const asset = assets.find((a) => a.assetId === singleAssetId);
      const source = resolveSingleSystemSource();
      if (!asset || !source) return;

      setGenerating(true);
      try {
        const { plans, warnings: genWarnings } = generateSingleSystem({
          asset,
          assetType: assetTypes.find((t) => t.uuid === asset.assetType),
          source,
          catalogs,
          profiles,
        });
        setWarnings(genWarnings);
        setResult(await applyBootstrapPlans(plans));
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), 'error');
      } finally {
        setGenerating(false);
      }
      return;
    }

    const catalogRecord = catalogs.find((c) => c.uuid === catalogUuid);
    if (!catalogRecord || categoryState.status !== 'ready') return;

    setGenerating(true);
    try {
      const { plans, warnings: genWarnings } =
        methodology === 'nist'
          ? generateNist({ assets, assetTypes, categoryRows, catalog: catalogRecord.artifact })
          : generateBsi({
              assets,
              assetTypes,
              categoryRows,
              catalog: catalogRecord.artifact,
              ismsSystemName: ISMS_SYSTEM_NAME,
            });
      setWarnings(genWarnings);
      const applied = await applyBootstrapPlans(plans);
      setResult(applied);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setGenerating(false);
    }
  }

  const loading = assetsLoading || catalogsLoading;
  const hasAssets = assets.length > 0;
  const hasCatalogs = catalogs.length > 0;
  // Single System uses no target-object categories, so only NIST/BSI-style wait for them.
  const needsCategories = methodology !== 'single-system';
  const categoriesReady = !needsCategories || categoryState.status === 'ready';
  const canGenerate =
    (methodology === 'single-system' ? Boolean(singleAssetId && singleSourceUuid) : Boolean(catalogUuid)) &&
    baselineGate.usable &&
    categoriesReady;

  return (
    <main data-testid="bootstrap-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>🧭 {t('bootstrap_page_heading')}</h1>
      <p>
        <small>{t('bootstrap_intro')}</small>
      </p>

      {loading && <p>{t('common_loading')}</p>}

      {!loading && !hasAssets && (
        <p data-testid="bootstrap-no-assets" role="alert">
          ⚠️ {t('bootstrap_no_assets_hint_pre')} <Link to="/assets">{t('landing_feature_assets')}</Link>
          {t('bootstrap_no_assets_hint_mid')}
        </p>
      )}

      {!loading && hasAssets && !hasCatalogs && (
        <p data-testid="bootstrap-no-catalogs" role="alert">
          ⚠️ {t('bootstrap_no_catalogs_hint_pre')} <Link to="/catalogs">{t('landing_feature_catalogs')}</Link>
          {t('bootstrap_no_catalogs_hint_mid')} <Link to="/library">{t('landing_feature_library')}</Link>.
        </p>
      )}

      {!loading && hasAssets && hasCatalogs && (
        <>
          <fieldset>
            <legend>{t('bootstrap_step_methodology_heading')}</legend>
            <label>
              <input
                type="radio"
                name="methodology"
                value="nist"
                checked={methodology === 'nist'}
                onChange={() => setMethodology('nist')}
                data-testid="bootstrap-methodology-nist"
              />{' '}
              {t('bootstrap_methodology_nist_label')}
            </label>
            <p>
              <small>{t('bootstrap_methodology_nist_hint')}</small>
            </p>
            <label>
              <input
                type="radio"
                name="methodology"
                value="bsi"
                checked={methodology === 'bsi'}
                onChange={() => setMethodology('bsi')}
                data-testid="bootstrap-methodology-bsi"
              />{' '}
              {t('bootstrap_methodology_bsi_label')}
            </label>
            <p>
              <small>{t('bootstrap_methodology_bsi_hint')}</small>
            </p>
            <label>
              <input
                type="radio"
                name="methodology"
                value="single-system"
                checked={methodology === 'single-system'}
                onChange={() => setMethodology('single-system')}
                data-testid="bootstrap-methodology-single-system"
              />{' '}
              {t('bootstrap_methodology_single_label')}
            </label>
            <p>
              <small>{t('bootstrap_methodology_single_hint')}</small>
            </p>
          </fieldset>

          {methodology === 'single-system' ? (
            <fieldset>
              <legend>{t('bootstrap_step_single_heading')}</legend>
              <label>
                {t('bootstrap_single_asset_label')}
                <select
                  data-testid="bootstrap-single-asset-select"
                  value={singleAssetId}
                  onChange={(e) => setSingleAssetId(e.target.value)}
                >
                  <option value="">{t('bootstrap_single_asset_placeholder')}</option>
                  {assets.map((a) => (
                    <option key={a.assetId} value={a.assetId}>
                      {a.name} ({a.assetId})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('bootstrap_single_source_label')}
                <select
                  data-testid="bootstrap-single-source-select"
                  value={singleSourceUuid}
                  onChange={(e) => setSingleSourceUuid(e.target.value)}
                >
                  <option value="">{t('bootstrap_single_source_placeholder')}</option>
                  <optgroup label={t('bootstrap_single_source_group_catalogs')}>
                    {catalogs.map((c) => (
                      <option key={c.uuid} value={c.uuid}>
                        {c.artifact.metadata.title}
                        {singleSourceGate.markerFor(c.uuid) && ` — ${singleSourceGate.markerFor(c.uuid)}`}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('bootstrap_single_source_group_profiles')}>
                    {profiles.map((p) => (
                      <option key={p.uuid} value={p.uuid}>
                        {p.artifact.metadata.title}
                        {singleSourceGate.markerFor(p.uuid) && ` — ${singleSourceGate.markerFor(p.uuid)}`}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            </fieldset>
          ) : (
            <fieldset>
              <legend>{t('bootstrap_step_catalog_heading')}</legend>
              <label>
                {t('bootstrap_catalog_label')}
                <select
                  data-testid="bootstrap-catalog-select"
                  value={catalogUuid}
                  onChange={(e) => setCatalogUuid(e.target.value)}
                >
                  <option value="">{t('bootstrap_catalog_placeholder')}</option>
                  {catalogs.map((c) => (
                    <option key={c.uuid} value={c.uuid}>
                      {c.artifact.metadata.title}
                      {catalogGate.markerFor(c.uuid) && ` — ${catalogGate.markerFor(c.uuid)}`}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                <small>{t('bootstrap_profile_note')}</small>
              </p>
            </fieldset>
          )}

          {baselineGate.pending && (
            <p>
              <small>{t('gate_checking')}</small>
            </p>
          )}
          {baselineGate.notice}

          {needsCategories && categoryState.status === 'loading' && (
            <p data-testid="bootstrap-categories-loading" role="status">
              <small>{t('bootstrap_categories_loading')}</small>
            </p>
          )}
          {needsCategories && categoryState.status === 'error' && (
            <p data-testid="bootstrap-categories-error" role="alert">
              ⚠️ {upstreamErrorMessage(t, categoryState.error)}{' '}
              <button type="button" onClick={loadCategories} data-testid="bootstrap-categories-retry">
                {t('bootstrap_categories_retry')}
              </button>
            </p>
          )}

          <button
            type="button"
            disabled={!canGenerate || generating}
            onClick={() => void onGenerate()}
            data-testid="bootstrap-generate"
          >
            {generating ? t('bootstrap_generating') : t('bootstrap_generate_button')}
          </button>

          {warnings.length > 0 && (
            <div data-testid="bootstrap-warnings">
              <strong>{t('bootstrap_warnings_heading')}</strong>
              <ul>
                {warnings.map((w) => (
                  <li key={w}>⚠️ {w}</li>
                ))}
              </ul>
            </div>
          )}

          {result && (
            <p data-testid="bootstrap-result">
              ✅ {t('bootstrap_result_summary', { created: String(result.created), updated: String(result.updated) })}{' '}
              <Link to="/ssps">{t('bootstrap_result_view_link')}</Link>
            </p>
          )}
        </>
      )}
    </main>
  );
}
