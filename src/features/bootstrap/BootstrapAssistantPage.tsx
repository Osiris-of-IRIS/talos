// SSP Bootstrap Assistant: generate/update SSPs from an uploaded asset list, each importing a baseline
// profile; a re-run asks whether to update or recreate. Decision IDs: ADR-0026, ADR-0053, ADR-0006, ADR-0099.
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { UncoveredCategories } from './UncoveredCategories';
import type { AppMessage } from '@/models/appMessage';
import { errorMessage, messageText } from '@/shared/messages';
import { useCallback, useEffect, useId, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { OscalNote } from '@/shared/OscalNote';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { loadTargetObjectCategories } from '@/data/targetObjectCategoryLoader';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { ResponsibilityStep } from './ResponsibilityStep';
import { useResponsibilities } from './useResponsibilities';
import { generateNist, type GenerateResult } from './generateNist';
import { generateBsi } from './generateBsi';
import { generateSingleSystem, type SingleSystemSource } from './generateSingleSystem';
import {
  applyBootstrapPlans,
  existingBootstrapSsps,
  type ApplyMode,
  type ApplyResult,
  type ExistingSsps,
} from './applyPlans';
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const ISMS_SYSTEM_NAME = 'ISMS';
/** Baseline changes the re-run question names one by one. */
const SHOWN = 3;

type Methodology = 'nist' | 'bsi' | 'single-system';

/** State of the BSI target-object-category hierarchy NIST/BSI-style generation needs (ADR-0026). */
type CategoryState =
  { status: 'loading' } | { status: 'ready' } | { status: 'error'; error: unknown };

export function BootstrapAssistantPage() {
  const { t } = useI18n();
  const hints = useId();
  // `t` is not memoized (I18nProvider): read it via a ref so the one-shot namespace load
  // effect below does not re-fire on every render (ADR-0039 localized upstream errors).
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const { assets, assetTypes, loading: assetsLoading, load: loadAssets } = useAssetsStore();
  const { items: catalogs, loading: catalogsLoading, load: loadCatalogs } = useCatalogsStore();
  // Read again after a run: its responsibilities are where the next one starts (ADR-0099).
  const [profilesKey, setProfilesKey] = useState(0);
  const profiles = useWorkspaceProfiles(profilesKey);
  const ssps = useWorkspaceArtifacts<SystemSecurityPlan>('systemSecurityPlan', profilesKey);
  const [categoryRows, setCategoryRows] = useState<TargetObjectCategory[]>([]);
  // Generate (NIST/BSI-style) waits for the hierarchy: generating without it skipped every asset
  // and reported every catalog category as unknown (todo.md follow-up of #4).
  const [categoryState, setCategoryState] = useState<CategoryState>({ status: 'loading' });
  const [catalogUuid, setCatalogUuid] = useState('');
  const [profileUuid, setProfileUuid] = useState('');
  const [methodology, setMethodology] = useState<Methodology>('nist');
  const [singleAssetId, setSingleAssetId] = useState('');
  const [singleSourceUuid, setSingleSourceUuid] = useState('');
  // Comma-separated information types for assets without any (ADR-0056); not a setting: per run.
  const [defaultInformationTypes, setDefaultInformationTypes] = useState('');
  const responsibilities = useResponsibilities(
    catalogs,
    profiles,
    methodology === 'single-system' ? singleSourceUuid : methodology === 'nist' ? profileUuid : catalogUuid,
    methodology === 'bsi',
    ssps,
  );
  // The other choices are two or three clicks; only what was typed or assigned is worth a question.
  const saved = useUnsavedChanges([defaultInformationTypes, responsibilities.changed && responsibilities.choices]);
  const [generating, setGenerating] = useState(false);
  const [warnings, setWarnings] = useState<AppMessage[]>([]);
  const [uncovered, setUncovered] = useState<readonly UncoveredCategory[]>([]);
  const [result, setResult] = useState<ApplyResult | null>(null);
  // A generated result waiting for the re-run answer (update / recreate / cancel, ADR-0053 §3).
  const [pending, setPending] = useState<({ generated: GenerateResult } & ExistingSsps) | null>(null);
  // Compliance gate (ADR-0040, G8): the baseline (catalog, or catalog/profile for single-system)
  // must be OSCAL-compliant. Bootstrap *output* is not gated: generated SSPs are drafts, flagged.
  const catalogGate = useGatedSelection(catalogs, catalogUuid, 'bootstrap-baseline');
  const profileGate = useGatedSelection(profiles, profileUuid, 'bootstrap-baseline');
  const singleSourceGate = useGatedSelection(
    [...catalogs, ...profiles],
    singleSourceUuid,
    'bootstrap-baseline',
  );
  const baselineGate =
    methodology === 'single-system'
      ? singleSourceGate
      : methodology === 'nist'
        ? profileGate
        : catalogGate;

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
        showToast(errorMessage(tRef.current, e), 'error');
      });
  }, [showToast]);

  useEffect(() => {
    void loadAssets();
    void loadCatalogs();
    loadCategories();
  }, [loadAssets, loadCatalogs, loadCategories]);

  function resolveSingleSystemSource(): SingleSystemSource | undefined {
    const catalogRecord = catalogs.find((c) => c.uuid === singleSourceUuid);
    if (catalogRecord) return { type: 'catalog', catalog: catalogRecord.artifact, uuid: catalogRecord.uuid };
    const profileRecord = profiles.find((p) => p.uuid === singleSourceUuid);
    if (profileRecord) return { type: 'profile', profile: profileRecord.artifact, uuid: profileRecord.uuid };
    return undefined;
  }

  /** Pure generation for the chosen methodology; undefined when an input is missing. */
  function generate(): GenerateResult | undefined {
    if (methodology === 'single-system') {
      const asset = assets.find((a) => a.assetId === singleAssetId);
      const source = resolveSingleSystemSource();
      if (!asset || !source) return undefined;
      return generateSingleSystem({
        asset,
        assetType: assetTypes.find((t) => t.uuid === asset.assetType),
        source,
        catalogs,
        profiles,
        workspaceAssets: assets,
        defaultInformationTypes,
      });
    }
    if (categoryState.status !== 'ready') return undefined;
    if (methodology === 'nist') {
      const profile = profiles.find((p) => p.uuid === profileUuid);
      return profile
        ? generateNist({ assets, assetTypes, categoryRows, profile, catalogs, profiles, defaultInformationTypes })
        : undefined;
    }
    const catalogRecord = catalogs.find((c) => c.uuid === catalogUuid);
    return catalogRecord
      ? generateBsi({
          assets,
          assetTypes,
          categoryRows,
          catalog: catalogRecord.artifact,
          ismsSystemName: ISMS_SYSTEM_NAME,
          defaultInformationTypes,
        })
      : undefined;
  }

  async function apply(generated: GenerateResult, mode: ApplyMode) {
    setPending(null);
    setGenerating(true);
    try {
      await responsibilities.keepRoles();
      setResult(await applyBootstrapPlans(generated.plans, { profiles: generated.profiles, mode }));
      setProfilesKey((k) => k + 1);
      saved();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function onGenerate() {
    setResult(null);
    if (!baselineGate.usable) return;
    let generated: GenerateResult | undefined;
    let found: ExistingSsps = { existing: 0, otherBaseline: [] };
    setGenerating(true);
    try {
      generated = generate();
      if (generated) generated = responsibilities.assign(generated, t('bootstrap_resp_overlay'));
      if (generated) found = await existingBootstrapSsps(generated.plans, generated.profiles ?? []);
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
      generated = undefined;
    } finally {
      setGenerating(false);
    }
    if (!generated) return;
    setWarnings(generated.warnings);
    setUncovered(generated.uncovered ?? []);
    // Ask before touching SSPs an earlier run generated (PO decision Q7, 2026-11-16).
    if (found.existing > 0) setPending({ generated, ...found });
    else await apply(generated, 'update');
  }

  const loading = assetsLoading || catalogsLoading;
  const hasAssets = assets.length > 0;
  const hasCatalogs = catalogs.length > 0;
  // Single System uses no target-object categories, so only NIST/BSI-style wait for them.
  const needsCategories = methodology !== 'single-system';
  const categoriesReady = !needsCategories || categoryState.status === 'ready';
  const baselinePicked =
    methodology === 'single-system'
      ? Boolean(singleAssetId && singleSourceUuid)
      : methodology === 'nist'
        ? Boolean(profileUuid)
        : Boolean(catalogUuid);
  const canGenerate = baselinePicked && baselineGate.usable && categoriesReady;

  return (
    <main data-testid="bootstrap-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="bootstrap" /> {t('bootstrap_page_heading')}</h1>
      <p>
        <small>{t('bootstrap_intro')}</small>
      </p>
      <OscalNote about="assistant_bootstrap" />

      {loading && <p>{t('common_loading')}</p>}

      {!loading && !hasAssets && (
        <p data-testid="bootstrap-no-assets" role="alert">
          <Icon name="warning" /> {t('bootstrap_no_assets_hint_pre')}{' '}
          <Link to="/assets">{t('landing_feature_assets')}</Link>
          {t('bootstrap_no_assets_hint_mid')}
        </p>
      )}

      {!loading && hasAssets && !hasCatalogs && (
        <p data-testid="bootstrap-no-catalogs" role="alert">
          <Icon name="warning" /> {t('bootstrap_no_catalogs_hint_pre')}{' '}
          <Link to="/catalogs">{t('landing_feature_catalogs')}</Link>
          {t('bootstrap_no_catalogs_hint_mid')}{' '}
          <Link to="/library">{t('landing_feature_library')}</Link>.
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
                aria-describedby={`${hints}-nist`}
              />{' '}
              {t('bootstrap_methodology_nist_label')}
            </label>
            <p>
              <small id={`${hints}-nist`}>{t('bootstrap_methodology_nist_hint')}</small>
            </p>
            <label>
              <input
                type="radio"
                name="methodology"
                value="bsi"
                checked={methodology === 'bsi'}
                onChange={() => setMethodology('bsi')}
                data-testid="bootstrap-methodology-bsi"
                aria-describedby={`${hints}-bsi`}
              />{' '}
              {t('bootstrap_methodology_bsi_label')}
            </label>
            <p>
              <small id={`${hints}-bsi`}>{t('bootstrap_methodology_bsi_hint')}</small>
            </p>
            <label>
              <input
                type="radio"
                name="methodology"
                value="single-system"
                checked={methodology === 'single-system'}
                onChange={() => setMethodology('single-system')}
                data-testid="bootstrap-methodology-single-system"
                aria-describedby={`${hints}-single`}
              />{' '}
              {t('bootstrap_methodology_single_label')}
            </label>
            <p>
              <small id={`${hints}-single`}>{t('bootstrap_methodology_single_hint')}</small>
            </p>
          </fieldset>

          {methodology === 'single-system' ? (
            <fieldset>
              <legend>{t('bootstrap_step_single_heading')}</legend>
              <Field label={t('bootstrap_single_asset_label')}>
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
              </Field>
              <Field label={t('bootstrap_single_source_label')}>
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
                        {singleSourceGate.markerFor(c.uuid) &&
                          ` — ${singleSourceGate.markerFor(c.uuid)}`}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('bootstrap_single_source_group_profiles')}>
                    {profiles.map((p) => (
                      <option key={p.uuid} value={p.uuid}>
                        {p.artifact.metadata.title}
                        {singleSourceGate.markerFor(p.uuid) &&
                          ` — ${singleSourceGate.markerFor(p.uuid)}`}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </Field>
            </fieldset>
          ) : methodology === 'nist' ? (
            <fieldset>
              <legend>{t('bootstrap_step_profile_heading')}</legend>
              {profiles.length === 0 ? (
                <p data-testid="bootstrap-no-profiles" role="alert">
                  <Icon name="warning" /> {t('bootstrap_no_profiles_hint_pre')}{' '}
                  <Link to="/profiles">{t('landing_feature_profiles')}</Link>
                  {t('bootstrap_no_profiles_hint_mid')}
                </p>
              ) : (
                <Field label={t('bootstrap_profile_label')}>
                  <select
                    data-testid="bootstrap-profile-select"
                    value={profileUuid}
                    onChange={(e) => setProfileUuid(e.target.value)}
                  >
                    <option value="">{t('bootstrap_profile_placeholder')}</option>
                    {profiles.map((p) => (
                      <option key={p.uuid} value={p.uuid}>
                        {p.artifact.metadata.title}
                        {profileGate.markerFor(p.uuid) && ` — ${profileGate.markerFor(p.uuid)}`}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </fieldset>
          ) : (
            <fieldset>
              <legend>{t('bootstrap_step_catalog_heading')}</legend>
              <Field label={t('bootstrap_catalog_label')}>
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
              </Field>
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
              <Icon name="warning" /> {errorMessage(t, categoryState.error)}{' '}
              <button
                type="button"
                onClick={loadCategories}
                data-testid="bootstrap-categories-retry"
              >
                {t('bootstrap_categories_retry')}
              </button>
            </p>
          )}

          <Field label={t('bootstrap_default_information_types_label')} hint={t('bootstrap_default_information_types_hint')}>
              <input
                type="text"
                value={defaultInformationTypes}
                onChange={(e) => setDefaultInformationTypes(e.target.value)}
                placeholder={t('bootstrap_default_information_types_placeholder')}
                data-testid="bootstrap-default-information-types"
              />
          </Field>

          <ResponsibilityStep state={responsibilities} onProfile={profiles.some((p) => p.uuid === (methodology === 'nist' ? profileUuid : singleSourceUuid)) && methodology !== 'bsi'} />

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
                {warnings.map((w) => messageText(t, w)).map((text) => (
                  <li key={text}><Icon name="warning" /> {text}</li>
                ))}
              </ul>
            </div>
          )}

          <UncoveredCategories categories={uncovered} />

          <Modal
            open={pending !== null}
            onClose={() => setPending(null)}
            title={t('bootstrap_rerun_dialog_title')}
          >
            <div data-testid="bootstrap-rerun-dialog">
              <p>{t('bootstrap_rerun_dialog_intro', { count: String(pending?.existing ?? 0) })}</p>
              {pending && pending.otherBaseline.length > 0 && (
                <div role="note" data-testid="bootstrap-rerun-baselines">
                  <p>
                    <strong>{t('bootstrap_rerun_baseline', { count: pending.otherBaseline.length })}</strong> {t('bootstrap_rerun_baseline_effect')}
                  </p>
                  <ul>
                    {pending.otherBaseline.slice(0, SHOWN).map((c, i) => (
                      <li key={i}>{t('bootstrap_rerun_baseline_item', c)}</li>
                    ))}
                    {pending.otherBaseline.length > SHOWN && <li>{t('bootstrap_rerun_baseline_more', { count: pending.otherBaseline.length - SHOWN })}</li>}
                  </ul>
                </div>
              )}
              <p>
                <button
                  type="button"
                  onClick={() => pending && void apply(pending.generated, 'update')}
                  data-testid="bootstrap-rerun-update"
                  aria-describedby={`${hints}-update`}
                >
                  {t('bootstrap_rerun_update')}
                </button>{' '}
                <small id={`${hints}-update`}>{t('bootstrap_rerun_update_hint')}</small>
              </p>
              <p>
                <button
                  type="button"
                  onClick={() => pending && void apply(pending.generated, 'recreate')}
                  data-testid="bootstrap-rerun-recreate"
                  aria-describedby={`${hints}-recreate`}
                >
                  {t('bootstrap_rerun_recreate')}
                </button>{' '}
                <small id={`${hints}-recreate`}>{t('bootstrap_rerun_recreate_hint')}</small>
              </p>
              <p>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  data-testid="bootstrap-rerun-cancel"
                >
                  {t('common_cancel')}
                </button>
              </p>
            </div>
          </Modal>

          {result && (
            <p data-testid="bootstrap-result">
              <Icon name="confirm" />{' '}
              {t('bootstrap_result_summary', {
                created: String(result.created),
                updated: String(result.updated),
              })}{' '}
              {result.profilesCreated + result.profilesUpdated > 0 &&
                `${t('bootstrap_result_profiles', {
                  created: String(result.profilesCreated),
                  updated: String(result.profilesUpdated),
                })} `}
              {result.groupsCreated > 0 && `${t('bootstrap_result_groups', { count: String(result.groupsCreated) })} `}
              {result.keptControls > 0 &&
                `${t('bootstrap_result_kept', { count: String(result.keptControls) })} `}
              {result.keptResponsibilities > 0 && `${t(result.keptResponsibilities === 1 ? 'bootstrap_result_resp_kept_one' : 'bootstrap_result_resp_kept', { count: result.keptResponsibilities })} `}
              <Link to="/ssps">{t('bootstrap_result_view_link')}</Link>
            </p>
          )}
        </>
      )}
    </main>
  );
}
