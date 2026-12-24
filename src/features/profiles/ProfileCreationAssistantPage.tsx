/**
 * Profile Creation Assistant (ADR-0032 §4, MVP Feedback "Profile Creation Assistant"): guided
 * profile creation — metadata, a single catalog/profile source, and an inclusion strategy (all /
 * specific controls / target-object hierarchy). Reuses the same building blocks as the plain
 * editor (MetadataEditor, EntitySearchField, ControlSelectionChecklist) plus the new
 * <TargetObjectPicker> — the assistant's own contribution is the guided flow and the
 * target-object inclusion mode, not a second implementation of anything the editor already has.
 * The filter by BSI's attributes narrows both ways of choosing controls (ADR-0097).
 * What the choice requires and lacks is named and can be taken along (ADR-0097 §11).
 * It creates complete profiles only: title, remarks, creator and source are required (ADR-0086).
 */
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';
import { useEffect, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { ensureArtifactResource } from '@/models/backMatter';
import { useCatalogControlsByUuid } from '@/features/shared/useCatalogControlsByUuid';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { resolveProfileEffectiveControls } from '@/data/profileImportResolution';
import { missingPrerequisites } from '@/data/prerequisites';
import { loadUserSettings } from '@/data/userSettingsStore';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import { loadTargetObjectCategories } from '@/data/targetObjectCategoryLoader';
import { errorMessage } from '@/shared/messages';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';
import { categoryTitlesInChain } from '@/data/targetObjectHierarchy';
import { ControlSelectionChecklist } from './ControlSelectionChecklist';
import { MissingPrerequisitesNotice } from './MissingPrerequisitesNotice';
import { TargetObjectPicker, matchedControlIds } from './TargetObjectPicker';
import { createBlankProfile } from './blank';
import { OscalNote } from '@/shared/OscalNote';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import type { Profile, ProfileImport } from '@/models/profile';
import { applyInclusion } from '@/models/profile';
import type { Control } from '@/models/control';
import { NO_ATTRIBUTE_FILTER, commonSecurityLevel } from '@/models/controlAttributes';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { describeStructure } from '@/models/profileTailoring';
import { PROFILE_SCOPE, getScope, withScope } from '@/models/scopeProps';
import { hasValidCreator } from '@/models/creator';
import { stampNew } from '@/models/documentVersion';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const repo = () => ArtifactRepository.forType<Profile>('profile');

type InclusionMode = 'all' | 'byId' | 'targetObject';

export function ProfileCreationAssistantPage() {
  const { t } = useI18n();
  // `t` is not memoized (I18nProvider): read it via a ref so the one-shot namespace load
  // effect below does not re-fire on every render (ADR-0039 localized upstream errors).
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const navigate = useNavigate();
  const workspaceCatalogs = useWorkspaceCatalogs();
  const workspaceProfiles = useWorkspaceProfiles();
  const catalogControlsByUuid = useCatalogControlsByUuid(workspaceCatalogs);
  const [draft, setDraft] = useState<Profile>(createBlankProfile());
  const [sourcePick, setSourcePick] = useState('');
  const [mode, setMode] = useState<InclusionMode>('all');
  const [includeIds, setIncludeIds] = useState<Set<string>>(new Set());
  const [targetObjectUuids, setTargetObjectUuids] = useState<Set<string>>(new Set());
  const [productSpecOnly, setProductSpecOnly] = useState(false);
  const [attributeFilter, setAttributeFilter] = useState(NO_ATTRIBUTE_FILTER);
  const [withPrerequisites, setWithPrerequisites] = useState(false);
  const [categoryRows, setCategoryRows] = useState<TargetObjectCategory[]>([]);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges({ draft, sourcePick, mode, includeIds: [...includeIds], targetObjectUuids: [...targetObjectUuids], productSpecOnly, attributeFilter, withPrerequisites });
  // Compliance gate (ADR-0040, G4): only an OSCAL-compliant catalog/profile can be the source.
  const sourceGate = useGatedSelection([...workspaceCatalogs, ...workspaceProfiles], sourcePick, 'profile-assistant-source');

  useEffect(() => {
    // The answer can take a while; a page that was left has nothing to say any more.
    let active = true;
    void loadTargetObjectCategories()
      .then((loaded) => {
        if (!active) return;
        setCategoryRows(loaded.rows);
        const warning = upstreamWarningMessage(tRef.current, loaded);
        if (warning) showToast(warning, 'warning');
      })
      .catch((e: unknown) => {
        if (active) showToast(errorMessage(tRef.current, e), 'error');
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  // The assistant's draft is always a brand-new document (no edit mode) — seed the global
  // default creator (user settings, ADR-0033, ADR-0041) once on mount, same as the plain editor.
  useEffect(() => {
    let active = true;
    void loadUserSettings().then((settings) => {
      if (active) setDraft((prev) => applyDocumentDefaults(prev, settings));
    });
    return () => {
      active = false;
    };
  }, []);

  const sourceCatalog = workspaceCatalogs.find((c) => c.uuid === sourcePick);
  const sourceProfile = workspaceProfiles.find((p) => p.uuid === sourcePick);
  // A profile source's checklist/target-object universe is its own effective control set,
  // recursively resolved through its own imports (T-206, ADR-0032 §5) — same shape a catalog
  // source already has, so byId/targetObject modes are no longer catalog-only.
  const sourceProfileResolution = sourceProfile
    ? resolveProfileEffectiveControls(sourceProfile.artifact, workspaceCatalogs, workspaceProfiles)
    : undefined;
  const controlsById: Map<string, Control> | undefined = sourceCatalog
    ? catalogControlsByUuid.get(sourceCatalog.uuid)
    : sourceProfileResolution?.controlsById;
  const byUuid = new Map(categoryRows.map((r) => [r.uuid, r]));
  const eligibleTitles = new Set<string>();
  for (const uuid of targetObjectUuids) {
    for (const title of categoryTitlesInChain(uuid, byUuid)) eligibleTitles.add(title);
  }

  const chosenIds =
    mode === 'targetObject' && controlsById
      ? matchedControlIds(controlsById, eligibleTitles, productSpecOnly, attributeFilter)
      : [...includeIds];
  const lookUpControl = (id: string) => [...catalogControlsByUuid.values()].find((controls) => controls.has(id))?.get(id);
  const missingControls =
    mode !== 'all' && controlsById ? missingPrerequisites(new Set(chosenIds), controlsById, undefined, lookUpControl) : undefined;

  const sourceSearchItems: SearchItem[] = [
    ...[...workspaceCatalogs, ...workspaceProfiles].map(
      (r): SearchItem => ({
        id: r.uuid,
        title: r.artifact.metadata.title,
        badge: [r.origin, sourceGate.markerFor(r.uuid)].filter(Boolean).join(' · '),
      }),
    ),
  ];

  // byId/targetObject need a resolved control universe to pick from (a catalog directly, or a
  // profile's own effective set via T-206's recursive resolution); fall back to "all" once the
  // source no longer resolves to either.
  useEffect(() => {
    if (!controlsById && mode !== 'all') setMode('all');
  }, [controlsById, mode]);

  // Both selection sets are scoped to whichever source is currently picked (includeIds are
  // control-ids from that source's own catalog; a stale set from a previously-picked catalog
  // could reference ids that don't exist in the new one). Reset on every sourcePick change —
  // including intermediate keystrokes before a new pick is committed, since the old selection is
  // meaningless once the source it was scoped to is no longer picked.
  useEffect(() => {
    setIncludeIds(new Set());
    setTargetObjectUuids(new Set());
    setAttributeFilter(NO_ATTRIBUTE_FILTER);
    setWithPrerequisites(false);
  }, [sourcePick]);

  // Required here, not in the editor, where a draft may stay incomplete (ADR-0086, ADR-0019).
  const missing = [
    !draft.metadata.title.trim() && t('md_title_label'),
    !draft.metadata.remarks?.trim() && t('md_remarks_label'),
    !hasValidCreator(draft.metadata) && t('md_creator_label'),
    !(sourceCatalog ?? sourceProfile) && t('ci_source_label'),
  ].filter((name): name is string => Boolean(name));
  const canCreate = missing.length === 0 && sourceGate.usable;

  async function onCreate() {
    if (!canCreate) return;
    const target = sourceCatalog ?? sourceProfile;
    if (!target) return;
    setSaving(true);
    try {
      const toSave = structuredClone(draft);
      // The target objects chosen below are BSI's scope of the profile, unless one was typed (ADR-0088).
      if (mode === 'targetObject' && !getScope(toSave.metadata.props, 'targetObjects')) {
        const titles = categoryRows.filter((c) => targetObjectUuids.has(c.uuid)).map((c) => c.title);
        toSave.metadata.props = withScope(toSave.metadata.props, 'targetObjects', titles.join(', '));
      }
      const taken = mode === 'targetObject' && withPrerequisites ? (missingControls?.addable ?? []) : [];
      const ids = [...chosenIds, ...taken.map((p) => p.control.id)];
      // Likewise the security level, if the filter left only one (ADR-0097 §5).
      if (mode !== 'all' && !getScope(toSave.metadata.props, 'securityLevel')) {
        const controls = ids.map((id) => controlsById?.get(id)).filter((c): c is Control => c !== undefined);
        const level = commonSecurityLevel(attributeFilter, controls);
        if (level) toSave.metadata.props = withScope(toSave.metadata.props, 'securityLevel', level);
      }
      stampNew(toSave);
      const resourceUuid = ensureArtifactResource(toSave, target.uuid, target.artifact.metadata.title);
      const imp: ProfileImport = { href: `#${resourceUuid}` };
      applyInclusion(imp, mode === 'all' ? { mode: 'all' } : { mode: 'byId', ids });
      toSave.imports = [imp];
      await repo().create({ uuid: toSave.uuid, type: 'profile', origin: 'user', artifact: describeStructure(toSave) });
      saved();
      navigate(`/profiles/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main data-testid="profile-assistant">
      <p>
        <Link to="/profiles">← {t('landing_feature_profiles')}</Link>
      </p>
      <h1><Icon name="profileAssistant" /> {t('profile_assistant_heading')}</h1>
      <p>
        <small>{t('profile_assistant_intro')}</small>
      </p>
      <OscalNote about="assistant_profile" />

      <fieldset>
        <legend>{t('profile_assistant_step_metadata')}</legend>
        <MetadataEditor artifact={draft} onChange={setDraft} scopeFields={PROFILE_SCOPE} markOptional />
      </fieldset>

      <fieldset>
        <legend>{t('profile_assistant_step_source')}</legend>
        <Field label={t('profile_imports_add_aria')}>
          <EntitySearchField
            ariaLabel={t('profile_imports_add_aria')}
            dataTestId="profile-assistant-source-picker"
            items={sourceSearchItems}
            value={sourcePick}
            onChange={setSourcePick}
          />
        </Field>
        {sourceGate.pending && <small> {t('gate_checking')}</small>}
        {sourceGate.notice}
      </fieldset>

      {sourcePick && sourceGate.usable && (
        <fieldset>
          <legend>{t('profile_assistant_step_inclusion')}</legend>
          <label>
            <input
              type="radio"
              name="inclusion-mode"
              checked={mode === 'all'}
              onChange={() => setMode('all')}
              data-testid="profile-assistant-mode-all"
            />{' '}
            {t('profile_imports_mode_all')}
          </label>{' '}
          <label>
            <input
              type="radio"
              name="inclusion-mode"
              checked={mode === 'byId'}
              onChange={() => setMode('byId')}
              disabled={!controlsById}
              data-testid="profile-assistant-mode-by-id"
            />{' '}
            {t('profile_imports_mode_by_id')}
          </label>{' '}
          <label>
            <input
              type="radio"
              name="inclusion-mode"
              checked={mode === 'targetObject'}
              onChange={() => setMode('targetObject')}
              disabled={!controlsById}
              data-testid="profile-assistant-mode-target-object"
            />{' '}
            {t('profile_assistant_mode_target_object')}
          </label>

          {sourceProfileResolution?.hasUnresolved && (
            <p data-testid="profile-assistant-nested-unresolved-hint">
              <small><Icon name="warning" /> {t('profile_imports_nested_unresolved_hint')}</small>
            </p>
          )}

          {mode === 'byId' && controlsById && (
            <ControlSelectionChecklist
              controlsById={controlsById}
              selectedIds={includeIds}
              onChange={setIncludeIds}
              prerequisites={missingControls}
              dataTestId="profile-assistant-checklist"
              attributeFilter={attributeFilter}
              onAttributeFilterChange={setAttributeFilter}
            />
          )}

          {mode === 'targetObject' && controlsById && (
            <TargetObjectPicker
              categoryRows={categoryRows}
              controlsById={controlsById}
              selectedUuids={targetObjectUuids}
              onChange={setTargetObjectUuids}
              productSpecOnly={productSpecOnly}
              onProductSpecOnlyChange={setProductSpecOnly}
              attributeFilter={attributeFilter}
              onAttributeFilterChange={setAttributeFilter}
            />
          )}

          {mode === 'targetObject' && missingControls && (
            <MissingPrerequisitesNotice
              missing={missingControls}
              action={
                <label>
                  <input
                    type="checkbox"
                    checked={withPrerequisites}
                    onChange={(e) => setWithPrerequisites(e.target.checked)}
                    data-testid="prerequisites-include"
                  />{' '}
                  {t('prerequisites_include', { count: missingControls.addable.length })}
                </label>
              }
            />
          )}
        </fieldset>
      )}

      <p>
        <small>{t('profile_assistant_merge_note')}</small>
      </p>

      {missing.length > 0 && (
        <p id="profile-assistant-missing" data-testid="profile-assistant-missing" role="status">
          <Icon name="tip" /> {t('form_still_missing', { fields: missing.join(', ') })}
        </p>
      )}
      <button type="button" aria-describedby={missing.length > 0 ? 'profile-assistant-missing' : undefined} disabled={!canCreate || saving} onClick={() => void onCreate()} data-testid="profile-assistant-create">
        <Icon name="confirm" /> {t('profile_assistant_create_button')}
      </button>
    </main>
  );
}
