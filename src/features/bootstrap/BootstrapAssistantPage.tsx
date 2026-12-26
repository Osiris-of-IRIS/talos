// SSP Bootstrap Assistant: generate/update SSPs from an uploaded asset list, each importing a baseline
// profile; a re-run asks whether to update or recreate. Two steps: what to build on, then the details. Decision IDs: ADR-0026, ADR-0053, ADR-0006, ADR-0099, ADR-0106, ADR-0111.
import { BootstrapResult, type BootstrapRun } from './BootstrapResult';
import { errorMessage } from '@/shared/messages';
import { useCallback, useEffect, useId, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { OscalNote } from '@/shared/OscalNote';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { useAssetsStore } from '@/features/assets/store';
import { useCatalogsStore } from '@/features/catalogs/store';
import type { OscalArtifact } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { loadTargetObjectCategories } from '@/data/targetObjectCategoryLoader';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { ResponsibilityStep } from './ResponsibilityStep';
import { useResponsibilities } from './useResponsibilities';
import { BaselineStep } from './BaselineStep';
import { isChosen, NO_BASELINE, sourceUuidOf } from './baselineChoice';
import { RerunDialog } from './RerunDialog';
import { useBootstrapStep } from './useBootstrapStep';
import { generateNist, type GenerateResult } from './generateNist';
import { generateBsi } from './generateBsi';
import { generateSingleSystem, type SingleSystemSource } from './generateSingleSystem';
import {
  applyBootstrapPlans,
  existingBootstrapSsps,
  type ApplyMode,
  type ExistingSsps,
} from './applyPlans';
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const ISMS_SYSTEM_NAME = 'ISMS';

/** State of the BSI target-object-category hierarchy NIST/BSI-style generation needs (ADR-0026). */
type CategoryState =
  { status: 'loading' } | { status: 'ready' } | { status: 'error'; error: unknown };

export function BootstrapAssistantPage() {
  const { t } = useI18n();
  const missingHint = useId();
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
  const [choice, setChoice] = useState(NO_BASELINE);
  const { methodology } = choice;
  const sourceUuid = sourceUuidOf(choice);
  const { step, heading, go } = useBootstrapStep(isChosen(choice));
  // Comma-separated information types for assets without any (ADR-0056); not a setting: per run.
  const [defaultInformationTypes, setDefaultInformationTypes] = useState('');
  const responsibilities = useResponsibilities(
    catalogs,
    profiles,
    sourceUuid,
    methodology === 'bsi',
    ssps,
  );
  // The other choices are two or three clicks; only what was typed or assigned is worth a question.
  const [usedInformationTypes, setUsedInformationTypes] = useState('');
  useUnsavedChanges([defaultInformationTypes, responsibilities.changed], [usedInformationTypes, false]);
  const [generating, setGenerating] = useState(false);
  const [run, setRun] = useState<BootstrapRun | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  // A generated result waiting for the re-run answer (update / recreate / cancel, ADR-0053 §3).
  const [pending, setPending] = useState<({ generated: GenerateResult } & ExistingSsps) | null>(null);
  // Compliance gate (ADR-0040, G8): the baseline (catalog, or catalog/profile for single-system)
  // must be OSCAL-compliant. Bootstrap *output* is not gated: generated SSPs are drafts, flagged.
  const baselineGate = useGatedSelection([...catalogs, ...profiles], sourceUuid, 'bootstrap-baseline');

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
    const catalogRecord = catalogs.find((c) => c.uuid === sourceUuid);
    if (catalogRecord) return { type: 'catalog', catalog: catalogRecord.artifact, uuid: catalogRecord.uuid };
    const profileRecord = profiles.find((p) => p.uuid === sourceUuid);
    if (profileRecord) return { type: 'profile', profile: profileRecord.artifact, uuid: profileRecord.uuid };
    return undefined;
  }

  /** Pure generation for the chosen methodology; undefined when an input is missing. */
  function generate(): GenerateResult | undefined {
    if (methodology === 'single-system') {
      const asset = assets.find((a) => a.assetId === choice.singleAssetId);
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
      const profile = profiles.find((p) => p.uuid === sourceUuid);
      return profile
        ? generateNist({ assets, assetTypes, categoryRows, profile, catalogs, profiles, defaultInformationTypes })
        : undefined;
    }
    const catalogRecord = catalogs.find((c) => c.uuid === sourceUuid);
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
      const result = await applyBootstrapPlans(generated.plans, { profiles: generated.profiles, mode });
      setRun({ result, warnings: generated.warnings, uncovered: generated.uncovered ?? [], covered: generated.covered ?? [] });
      setResultOpen(true);
      setProfilesKey((k) => k + 1);
      setUsedInformationTypes(defaultInformationTypes);
      responsibilities.saved();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function onGenerate() {
    setRun(null);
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
  // Required here (ADR-0086).
  const missing = [
    methodology === 'single-system' && !choice.singleAssetId && t('bootstrap_single_asset_label'),
    !sourceUuid && t({ nist: 'bootstrap_profile_label', bsi: 'bootstrap_catalog_label', 'single-system': 'bootstrap_single_source_label' }[methodology]),
  ].filter((name): name is string => Boolean(name));
  const canGenerate = isChosen(choice) && baselineGate.usable && categoriesReady;
  const methodologyName = t(`bootstrap_methodology_${methodology === 'single-system' ? 'single' : methodology}_label`);
  const chosen = [methodologyName, assets.find((a) => methodology === 'single-system' && a.assetId === choice.singleAssetId)?.name, baselineGate.selected && (baselineGate.selected.artifact as OscalArtifact).metadata.title].filter(Boolean).join(' · ');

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
          <h2 ref={heading} tabIndex={-1}>
            {t(step === 1 ? 'bootstrap_step_1' : 'bootstrap_step_2')}
          </h2>
          {step === 1 ? (
            <>
              {responsibilities.changedHere && (
                <p data-testid="bootstrap-roles-note">
                  <Icon name="tip" /> {t('bootstrap_roles_note')}
                </p>
              )}
              <BaselineStep choice={choice} onChange={(change) => setChoice((c) => ({ ...c, ...change }))} assets={assets} catalogs={catalogs} profiles={profiles} markerFor={baselineGate.markerFor} />
            </>
          ) : (
            <p data-testid="bootstrap-choice">
              {t('bootstrap_choice', { choice: chosen })}{' '}
              <button type="button" onClick={() => go(1)} data-testid="bootstrap-back">
                <Icon name="edit" /> {t('bootstrap_back')}
              </button>
            </p>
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

          {step === 1 ? (
            <>
              {missing.length > 0 && (
                <p id={missingHint} role="status">
                  <Icon name="tip" /> {t('form_still_missing', { fields: missing.join(', ') })}
                </p>
              )}
              <button type="button" disabled={!canGenerate} aria-describedby={missing.length > 0 ? missingHint : undefined} onClick={() => go(2)} data-testid="bootstrap-next">
                {t('bootstrap_next')} →
              </button>
            </>
          ) : (
            <>
              <Field label={t('bootstrap_default_information_types_label')} hint={t('bootstrap_default_information_types_hint')}>
                <input
                  type="text"
                  value={defaultInformationTypes}
                  onChange={(e) => setDefaultInformationTypes(e.target.value)}
                  placeholder={t('bootstrap_default_information_types_placeholder')}
                  data-testid="bootstrap-default-information-types"
                />
              </Field>

              <ResponsibilityStep state={responsibilities} onProfile={methodology !== 'bsi' && profiles.some((p) => p.uuid === sourceUuid)} />

              {/* The second click of a double-click on "Next" can land here: it must not start a run. */}
              <button
                type="button"
                disabled={!canGenerate || generating}
                onClick={(e) => {
                  if (e.detail < 2) void onGenerate();
                }}
                data-testid="bootstrap-generate"
              >
                {generating ? t('bootstrap_generating') : t('bootstrap_generate_button')}
              </button>{' '}
              {run && (
                <>
                  <button type="button" onClick={() => setResultOpen(true)} data-testid="bootstrap-result-open">
                    {t('bootstrap_result_again')}
                  </button>
                  <BootstrapResult run={run} open={resultOpen} onClose={() => setResultOpen(false)} />
                </>
              )}
            </>
          )}

          <RerunDialog
            question={pending}
            onAnswer={(mode) => {
              if (mode && pending) void apply(pending.generated, mode);
              else setPending(null);
            }}
          />
        </>
      )}
    </main>
  );
}
