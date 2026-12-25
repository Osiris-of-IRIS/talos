// SSP editor (create + edit), tabbed like the read page (ADR-0047): Metadata (incl. SSP groups) · Import
// profile · System characteristics · System implementation · Control implementation · Back-Matter. The
// tabs replace the collapsible sections. Decision IDs: ADR-0003, ADR-0017, ADR-0019, ADR-0023, ADR-0032,
// ADR-0040, ADR-0041, ADR-0047 (feature IMPL-002, T-111, T-204).
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import {
  useDraftCompliance,
  useRecordsCompliance,
} from '@/features/shared/compliance/useCompliance';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { gateDecision } from '@/models/compliance';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceComponentDefinitions } from '@/features/shared/useWorkspaceComponentDefinitions';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { useWorkspaceSspGroups } from '@/features/shared/useWorkspaceSspGroups';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { getSspGroupIds, setSspGroupIds } from '@/data/sspGroupMembership';
import { groupDepth } from '@/data/sspGroupHierarchy';
import { FillFromDefinitions } from './FillFromDefinitions';
import { getSspAssetType } from './sspAssetType';
import {
  propagationScopesFor,
  resolveScopeTargets,
  previewByComponentField,
  propagateByComponentField,
  propagateComponentImport,
} from './propagateChange';
import type { PropagationScope } from './propagateChange';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { ensureArtifactResource } from '@/models/backMatter';
import { resolveProfileControlIds } from '@/data/profileImportResolution';
import { resolveSspImportProfile } from '@/data/talosRules';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import { useSeedDefaultCreator } from '@/features/shared/useSeedDefaultCreator';
import { getUserSettingsSnapshot, loadUserSettings } from '@/data/userSettingsStore';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import { withThisSystemComponent } from './thisSystem';
import { SystemCharacteristicsEditor } from './SystemCharacteristicsEditor';
import { withComponentFromDefinition } from './componentImport';
import { SystemImplementationEditor } from './SystemImplementationEditor';
import { SspControlImplementationEditor, type ApplyArguments } from './SspControlImplementationEditor';
import { createBlankSsp } from './blank';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { DefinedComponent } from '@/models/componentDefinition';
import { stampNew } from '@/models/documentVersion';
import { changePlace, type ResponsibleChange, type ResponsibleSubject } from '@/data/responsiblePlaces';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const repo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');

function seededBlankSsp(): SystemSecurityPlan {
  const blank = createBlankSsp();
  const { settings, loaded } = getUserSettingsSnapshot();
  if (!loaded) return blank;
  const withDefaults = applyDocumentDefaults(blank, settings);
  return settings.ssp.seedThisSystemComponent ? withThisSystemComponent(withDefaults) : withDefaults;
}

export function SspEditorPage() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { showToast } = useToast();
  const catalogIndex = useCatalogIndex();
  const workspaceCatalogs = useWorkspaceCatalogs();
  const [componentDefsKey, setComponentDefsKey] = useState(0);
  const workspaceComponentDefs = useWorkspaceComponentDefinitions(componentDefsKey);
  const [profilesKey, setProfilesKey] = useState(0);
  const workspaceProfiles = useWorkspaceProfiles(profilesKey);
  const workspaceGroups = useWorkspaceSspGroups();
  const workspaceSsps = useWorkspaceSsps();
  const isNew = !uuid;
  // A new SSP is seeded synchronously when the user settings are already loaded (normal case: boot
  // loads them), so there is no window in which it could be saved without its defaults; the
  // effects below are the (idempotent) fallback while they are still loading.
  const [draft, setDraft] = useState<SystemSecurityPlan | null>(() =>
    isNew ? seededBlankSsp() : null,
  );
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  useSeedDefaultCreator(isNew, setDraft);
  // A new SSP gets the `this-system` component when the user setting is on (default; ADR-0041,
  // ADR-0023 amendment). Idempotent, so StrictMode's double effect cannot add two.
  useEffect(() => {
    if (!isNew) return;
    let active = true;
    void loadUserSettings().then((settings) => {
      if (active && settings.ssp.seedThisSystemComponent) {
        setDraft((prev) => (prev ? withThisSystemComponent(prev) : prev));
      }
    });
    return () => {
      active = false;
    };
  }, [isNew]);
  // Live OSCAL compliance of the unsaved draft, debounced (ADR-0040) — never blocks editing or saving.
  const draftCompliance = useDraftCompliance('systemSecurityPlan', draft);
  // Compliance gate (ADR-0040): only an OSCAL-compliant profile can become the SSP's baseline (G1);
  // only compliant component-definitions feed by-component description prefill (G2).
  const profileGate = useInputGate(workspaceProfiles, 'ssp-import-profile');
  const componentDefReports = useRecordsCompliance(workspaceComponentDefs);
  const compliantComponentDefs = workspaceComponentDefs.filter(
    (r) => gateDecision(componentDefReports.get(r.uuid)).usable,
  );

  useEffect(() => {
    if (isNew || !uuid) return;
    let active = true;
    void repo()
      .get(uuid)
      .then((r) => {
        if (!active) return;
        if (r) setDraft(r.artifact);
        else setNotFound(true);
      });
    return () => {
      active = false;
    };
  }, [uuid, isNew]);

  if (notFound) {
    return (
      <main>
        <p>
          <Link to="/ssps">← {t('landing_feature_ssps')}</Link>
        </p>
        <p role="alert">{t('ssp_not_found')}</p>
      </main>
    );
  }
  if (!draft) return <main>{t('common_loading')}</main>;

  function update(next: SystemSecurityPlan) {
    setDraft(next);
  }

  /** Wire `import-profile` to a real workspace-profile picker (T-204, ADR-0032 §7): picking a
   * profile upgrades the href to a back-matter reference (same convention as every other
   * cross-artifact picker), then offers to add every control the profile resolves to as a blank
   * implemented-requirement — skipping any control-id already present, so re-picking the same
   * profile later only ever tops up what's missing rather than duplicating rows. Free text that
   * doesn't match a workspace profile passes through unchanged (manual/legacy hrefs keep working). */
  async function setImportProfile(typed: string) {
    const current = draft;
    if (!current) return;
    const matched = workspaceProfiles.find((p) => p.uuid === typed);
    if (!matched) {
      update({ ...current, importProfile: { ...current.importProfile, href: typed } });
      return;
    }
    // G1: a non-compliant profile is refused; the notice says why and which fields to fix.
    if (!(await profileGate.admit(matched))) return;
    const next = structuredClone(current);
    const resourceUuid = ensureArtifactResource(
      next,
      matched.uuid,
      matched.artifact.metadata.title,
    );
    next.importProfile.href = `#${resourceUuid}`;

    const { controlIds, withdrawnIds } = resolveProfileControlIds(
      matched.artifact,
      workspaceCatalogs,
      workspaceProfiles,
    );
    const existingIds = new Set(
      next.controlImplementation.implementedRequirements.map((ir) => ir.controlId),
    );
    // A withdrawn control asks nothing any more: no new requirement for it (ADR-0055).
    const withdrawn = new Set(withdrawnIds.filter((id) => !existingIds.has(id)));
    const idsToAdd = controlIds.filter((id) => !existingIds.has(id) && !withdrawn.has(id));
    const withdrawnNote = withdrawn.size > 0 ? ` ${t('withdrawn_not_offered', { count: withdrawn.size })}` : '';

    if (
      idsToAdd.length > 0 &&
      globalThis.confirm(
        t('ssp_import_profile_add_controls_confirm', {
          count: String(idsToAdd.length),
          title: matched.artifact.metadata.title,
        }) + withdrawnNote,
      )
    ) {
      for (const controlId of idsToAdd) {
        next.controlImplementation.implementedRequirements.push({
          uuid: globalThis.crypto.randomUUID(),
          controlId,
          byComponents: [],
        });
      }
      showToast(t('ssp_import_profile_added_toast', { count: String(idsToAdd.length) }), 'success');
    }
    update(next);
  }

  function toggleGroup(groupUuid: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const current = new Set(getSspGroupIds(next));
      if (current.has(groupUuid)) current.delete(groupUuid);
      else current.add(groupUuid);
      setSspGroupIds(next, [...current]);
      return next;
    });
  }

  // "Apply to..." (T-512, ADR-0037): null while the SSP is unsaved (isNew) — there's no persisted
  // uuid yet for other SSPs to have been matched against, so the controls stay hidden rather than
  // shown disabled. Once saved, scope options come from the SSP's *own* asset-type/groups only.
  const applyToScopes: PropagationScope[] | null = isNew
    ? null
    : propagationScopesFor(draft, workspaceGroups);

  const targetsOf = (scope: PropagationScope) => resolveScopeTargets(scope, draft!.uuid, workspaceSsps, workspaceGroups);
  const applyByComponentField = (...[scope, component, controlId, status, description, controlLabel]: ApplyArguments) =>
    propagateByComponentField(component, controlId, status, description, targetsOf(scope), draft!.backMatter, {
      sourceTitle: draft!.metadata.title,
      controlLabel,
    });
  const previewApplying = (...[scope, component, controlId, status, description]: ApplyArguments) =>
    previewByComponentField(component, controlId, status, description, targetsOf(scope), draft!.backMatter);

  function applyComponentImport(
    scope: PropagationScope,
    componentDefinitionUuid: string,
    component: DefinedComponent,
  ) {
    return propagateComponentImport(componentDefinitionUuid, component, targetsOf(scope));
  }

  function removeByComponentsReferencing(componentUuid: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      for (const ir of next.controlImplementation.implementedRequirements) {
        ir.byComponents = (ir.byComponents ?? []).filter(
          (bc) => bc.componentUuid !== componentUuid,
        );
      }
      return next;
    });
  }

  const responsible = {
    metadata: draft.metadata,
    onResponsible: (subject: ResponsibleSubject, change: ResponsibleChange) => update(changePlace('systemSecurityPlan', draft, subject, change)),
  };

  async function save() {
    const current = draft;
    if (!current || !current.metadata.title.trim()) return;
    setSaving(true);
    try {
      const toSave = structuredClone(current);
      if (isNew) {
        stampNew(toSave);
        await repo().create({
          uuid: toSave.uuid,
          type: 'systemSecurityPlan',
          origin: 'user',
          artifact: toSave,
        });
      } else {
        await repo().update(toSave.uuid, toSave);
      }
      saved();
      navigate(`/ssps/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  const importProfileSearchItems: SearchItem[] = workspaceProfiles.map((p) => ({
    id: p.uuid,
    title: p.artifact.metadata.title,
    badge: [p.origin, profileGate.markerFor(p.uuid)].filter(Boolean).join(' · '),
  }));
  // Same resolution the import-profile compliance rule uses (ADR-0040 §1a), so the hint and the
  // compliance badge always agree.
  const importProfileResolution = resolveSspImportProfile(
    draft.importProfile,
    draft.backMatter,
    workspaceProfiles,
  );
  const sspAssetType = getSspAssetType(draft);
  const memberGroupIds = new Set(getSspGroupIds(draft));
  const groupByUuid = new Map(workspaceGroups.map((g) => [g.uuid, g]));

  const renderMetadata = () => (
    <>
      <MetadataEditor artifact={draft} onChange={update} />
      <fieldset data-testid="ssp-groups-fieldset">
        <legend>{t('ssp_groups_heading')}</legend>
        {sspAssetType && (
          <p data-testid="ssp-asset-type-readout">
            <small>{t('ssp_asset_type_readout', { assetType: sspAssetType })}</small>
          </p>
        )}
        {workspaceGroups.length === 0 ? (
          <p>
            <small>
              {t('ssp_groups_none_yet_pre')}{' '}
              <Link to="/ssp-groups">{t('landing_feature_ssp_groups')}</Link>.
            </small>
          </p>
        ) : (
          <ul data-testid="ssp-editor-group-list">
            {workspaceGroups.map((g) => (
              <li
                key={g.uuid}
                style={{ paddingLeft: `${groupDepth(g.uuid, groupByUuid) * 1.5}rem` }}
              >
                <label>
                  <input
                    type="checkbox"
                    data-testid="ssp-group-membership-checkbox"
                    checked={memberGroupIds.has(g.uuid)}
                    onChange={() => toggleGroup(g.uuid)}
                  />{' '}
                  {g.title}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
    </>
  );
  const renderImportProfile = () => (
    <fieldset>
      <legend>{t('ssp_import_profile_heading')}</legend>
      <Field label={t('ssp_import_profile_label')} hint={t('ssp_import_profile_hint')}>
        <EntitySearchField
          dataTestId="ssp-import-profile"
          value={draft.importProfile.href}
          placeholder={t('ssp_import_profile_placeholder')}
          items={importProfileSearchItems}
          onChange={(v) => void setImportProfile(v)}
        />
      </Field>
      {profileGate.notice}
      {importProfileResolution.status === 'workspace' && (
        <small data-testid="ssp-import-profile-resolved">
          {' '}
          ✓ {importProfileResolution.profile.artifact.metadata.title}
        </small>
      )}
      {importProfileResolution.status === 'external' && (
        <small data-testid="ssp-import-profile-external"> {t('ssp_import_profile_external')}</small>
      )}
      {importProfileResolution.status === 'unresolved' && (
        <small data-testid="ssp-import-profile-unresolved">
          {' '}
          {t('ssp_import_profile_unresolved')}
        </small>
      )}
      {importProfileResolution.status === 'library' && (
        <small data-testid="ssp-import-profile-library">
          {' '}
          {t('ssp_import_profile_library', { title: importProfileResolution.entry.title })}
        </small>
      )}
      {importProfileResolution.status === 'ambiguous' && (
        <small data-testid="ssp-import-profile-ambiguous"> {t('ssp_import_profile_ambiguous')}</small>
      )}
      {(importProfileResolution.status === 'unresolved' ||
        importProfileResolution.status === 'library' ||
        importProfileResolution.status === 'ambiguous') && (
        <>
          {' '}
          <ResolveReferenceButton
            testId="ssp-import-profile-resolve"
            href={draft.importProfile.href}
            backMatter={draft.backMatter}
            targetTypes={['profile']}
            admit={async (r) => ((await profileGate.admit(r)) ? true : t('resolve_ref_blocked'))}
            onBind={(bind) => {
              // In the draft; saved with the SSP (ADR-0054 §3).
              const next = structuredClone(draft);
              next.importProfile = { ...next.importProfile, href: bind(next) };
              update(next);
              setProfilesKey((k) => k + 1);
            }}
          />
        </>
      )}
    </fieldset>
  );
  const renderCharacteristics = () => (
    <section data-testid="ssp-section-characteristics">
      <SystemCharacteristicsEditor
        {...responsible}
        value={draft.systemCharacteristics}
        onChange={(sc) => update({ ...draft, systemCharacteristics: sc })}
      />
    </section>
  );
  const fill = (
    <FillFromDefinitions
      ssp={draft}
      componentDefinitions={compliantComponentDefs}
      index={catalogIndex}
      onFill={(change) => setDraft((d) => (d ? change(d) : d))}
    />
  );
  const renderImplementation = () => (
    <section data-testid="ssp-section-implementation">
      {fill}
      <SystemImplementationEditor
        {...responsible}
        value={draft.systemImplementation}
        onChange={(si) => update({ ...draft, systemImplementation: si })}
        onComponentRemoved={removeByComponentsReferencing}
        workspaceComponentDefs={workspaceComponentDefs}
        backMatter={draft.backMatter}
        onImportComponent={(source, component) => {
          const next = withComponentFromDefinition(draft, source, component);
          update(next);
          return next.systemImplementation.components.at(-1)!.uuid;
        }}
        onMutateSsp={(mutate) => {
          const next = structuredClone(draft);
          mutate(next);
          update(next);
        }}
        onComponentDefsChanged={() => setComponentDefsKey((k) => k + 1)}
        applyToScopes={applyToScopes}
        onApplyComponentImport={applyComponentImport}
      />
    </section>
  );
  const renderControlImplementation = () => (
    <section data-testid="ssp-section-control-impl">
      {fill}
      <SspControlImplementationEditor
        {...responsible}
        value={draft.controlImplementation}
        onChange={(ci) => update({ ...draft, controlImplementation: ci })}
        systemComponents={draft.systemImplementation.components}
        catalogIndex={catalogIndex}
        importProfileHref={draft.importProfile?.href}
        backMatter={draft.backMatter}
        workspaceComponentDefs={compliantComponentDefs}
        applyToScopes={applyToScopes}
        onApplyByComponentField={applyByComponentField}
        onPreviewByComponentField={previewApplying}
      />
    </section>
  );

  return (
    <main data-testid="ssp-editor">
      <p>
        <Link to="/ssps">← {t('landing_feature_ssps')}</Link>
      </p>
      <h1>
        <Icon name={isNew ? 'add' : 'edit'} /> {t(isNew ? 'ssp_new' : 'ssp_edit_heading')}
      </h1>

      <ArtifactTabs
        type="systemSecurityPlan"
        metadata={renderMetadata}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={update} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          { id: 'import-profile', label: t('tab_import_profile'), render: renderImportProfile },
          { id: 'characteristics', label: t('tab_characteristics'), render: renderCharacteristics },
          {
            id: 'implementation',
            label: t('tab_implementation'),
            count: draft.systemImplementation.components.length,
            render: renderImplementation,
          },
          {
            id: 'control-implementation',
            label: t('tab_control_implementation'),
            count: draft.controlImplementation.implementedRequirements.length,
            render: renderControlImplementation,
          },
        ]}
      />

      <div>
        <button type="button" data-testid="save-ssp" onClick={() => void save()} disabled={saving}>
          <Icon name="save" /> {t('common_save')}
        </button>{' '}
        {!draft.metadata.title.trim() && <small>{t('cdef_title_required')}</small>}
        <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
      </div>
    </main>
  );
}
