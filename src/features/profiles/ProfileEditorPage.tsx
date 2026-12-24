// Profile editor (create + edit), tabbed like the read page (ADR-0047): Metadata · Imports · Groups ·
// Modify · Back-Matter. Decision IDs: ADR-0003, ADR-0032, ADR-0047 (feature CTRL-001, T-200/T-201).
import { useDraftCompliance } from '@/features/shared/compliance/useCompliance';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { saveProfile } from '@/data/saveProfile';
import { describeStructure } from '@/models/profileTailoring';
import { PROFILE_SCOPE } from '@/models/scopeProps';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { ensureArtifactResource } from '@/models/backMatter';
import { useCatalogControlsByUuid } from '@/features/shared/useCatalogControlsByUuid';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import type { ReferenceBinder } from '@/features/shared/references/binding';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import {
  resolveProfileImportSource,
  resolveProfileEffectiveControls,
  resolveProfileImportControls,
  unresolvedProfileImportHrefs,
  wouldCreateProfileCycle,
} from '@/data/profileImportResolution';
import { excludedPrerequisites, missingPrerequisites } from '@/data/prerequisites';
import { syncUnresolvedReferences } from '@/data/unresolvedReferences';
import { useSeedDefaultCreator } from '@/features/shared/useSeedDefaultCreator';
import { ControlSelectionChecklist } from './ControlSelectionChecklist';
import { createBlankProfile } from './blank';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import type { Control } from '@/models/control';
import type { Profile, ProfileImport, ProfileSetParameter } from '@/models/profile';
import { applyInclusion, applyExclusion } from '@/models/profile';
import { parseCommaList } from '@/data/commaList';
import { CommaListInput } from '@/shared/CommaListInput';
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { unresolvedTailoring } from '@/models/profileTailoring';
import { ProfileGroupsTab } from './ProfileGroupsTab';
import { ProfileModifyTab } from './ProfileModifyTab';
import { stampNew } from '@/models/documentVersion';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const repo = () => ArtifactRepository.forType<Profile>('profile');

export function ProfileEditorPage() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const titleRequired = useId();
  const isNew = !uuid;
  const [draft, setDraft] = useState<Profile | null>(isNew ? createBlankProfile() : null);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  const [importPick, setImportPick] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  // Stable per-row identity for set-parameters, kept in lockstep with
  // draft.modify.setParameters by every add/remove/load path below — `modify.set-parameters`
  // has no id field of its own (OSCAL), and keying the list by array index would let a later
  // row's <SetParameterValuesInput> (which buffers its own text locally) keep showing an
  // earlier row's stale text after a row above it is removed (React reuses the component
  // instance for a reused index/key without resetting its local state).
  const [spKeys, setSpKeys] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const workspaceCatalogs = useWorkspaceCatalogs(refreshKey);
  const workspaceProfiles = useWorkspaceProfiles(refreshKey);
  const catalogControlsByUuid = useCatalogControlsByUuid(workspaceCatalogs);
  useSeedDefaultCreator(isNew, setDraft);
  // Live OSCAL compliance of the unsaved draft, debounced (ADR-0040) — never blocks editing or saving.
  const draftCompliance = useDraftCompliance('profile', draft);
  // Compliance gate (ADR-0040, G3): a profile imports only OSCAL-compliant catalogs/profiles.
  const importGate = useInputGate([...workspaceCatalogs, ...workspaceProfiles], 'profile-import');

  useEffect(() => {
    if (isNew || !uuid) return;
    let active = true;
    void repo()
      .get(uuid)
      .then((r) => {
        if (!active) return;
        if (r) {
          setDraft(r.artifact);
          setSpKeys(
            (r.artifact.modify?.setParameters ?? []).map(() => globalThis.crypto.randomUUID()),
          );
        } else {
          setNotFound(true);
        }
      });
    return () => {
      active = false;
    };
  }, [uuid, isNew]);

  if (notFound) {
    return (
      <main>
        <p>
          <Link to="/profiles">← {t('landing_feature_profiles')}</Link>
        </p>
        <p role="alert">{t('profile_not_found')}</p>
      </main>
    );
  }
  if (!draft) return <main>{t('common_loading')}</main>;

  function update(next: Profile) {
    setDraft(next);
  }

  const draftUuid = draft.uuid;

  function patchImport(idx: number, mutator: (imp: ProfileImport) => void) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      mutator(next.imports[idx]!);
      return next;
    });
  }

  /** Add an import of the picked workspace catalog/profile (ADR-0032 §2): rejects a profile-import
   * cycle before committing, then references the target via a back-matter resource. */
  async function addImport() {
    const targetUuid = importPick.trim();
    if (!targetUuid) return;
    if (wouldCreateProfileCycle(draftUuid, targetUuid, workspaceProfiles)) {
      setImportError(t('profile_imports_cycle_error'));
      return;
    }
    const catalog = workspaceCatalogs.find((c) => c.uuid === targetUuid);
    const profile = workspaceProfiles.find((p) => p.uuid === targetUuid);
    const target = catalog ?? profile;
    if (!target) return;
    if (!(await importGate.admit(target))) return;
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const resourceUuid = ensureArtifactResource(
        next,
        target.uuid,
        target.artifact.metadata.title,
      );
      const imp: ProfileImport = { href: `#${resourceUuid}` };
      applyInclusion(imp, { mode: 'all' });
      next.imports.push(imp);
      return next;
    });
    setImportPick('');
    setImportError(null);
  }

  function removeImport(idx: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.imports.splice(idx, 1);
      return next;
    });
  }

  function setImportMode(idx: number, mode: 'all' | 'byId') {
    patchImport(idx, (imp) =>
      applyInclusion(imp, mode === 'all' ? { mode: 'all' } : { mode: 'byId', ids: [] }),
    );
  }

  function setIncludeIds(idx: number, ids: Set<string>) {
    patchImport(idx, (imp) => applyInclusion(imp, { mode: 'byId', ids: [...ids] }));
  }

  function setIncludeIdsText(idx: number, text: string) {
    patchImport(idx, (imp) => applyInclusion(imp, { mode: 'byId', ids: parseCommaList(text) }));
  }

  function toggleExclude(idx: number, on: boolean) {
    patchImport(idx, (imp) => applyExclusion(imp, on ? [] : undefined));
  }

  function setExcludeIds(idx: number, ids: Set<string>) {
    patchImport(idx, (imp) => applyExclusion(imp, [...ids]));
  }

  function setExcludeIdsText(idx: number, text: string) {
    patchImport(idx, (imp) => applyExclusion(imp, parseCommaList(text)));
  }

  function addSetParameter() {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      (next.modify ??= {}).setParameters ??= [];
      next.modify.setParameters!.push({ paramId: '', values: [] });
      return next;
    });
    setSpKeys((prev) => [...prev, globalThis.crypto.randomUUID()]);
  }

  function patchSetParameter(idx: number, patch: Partial<ProfileSetParameter>) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      Object.assign(next.modify!.setParameters![idx]!, patch);
      return next;
    });
  }

  function removeSetParameter(idx: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.modify!.setParameters!.splice(idx, 1);
      return next;
    });
    setSpKeys((prev) => prev.filter((_, i) => i !== idx));
  }

  async function save() {
    const current = draft;
    if (!current || !current.metadata.title.trim()) return;
    setSaving(true);
    try {
      const toSave = structuredClone(describeStructure(current));
      if (isNew) {
        stampNew(toSave);
        await repo().create({
          uuid: toSave.uuid,
          type: 'profile',
          origin: 'user',
          artifact: toSave,
        });
      } else {
        await saveProfile(toSave.uuid, toSave);
      }
      await syncUnresolvedReferences(
        toSave.uuid,
        'profiles',
        'profile-import',
        unresolvedProfileImportHrefs(
          toSave.imports,
          toSave.backMatter,
          workspaceCatalogs,
          workspaceProfiles,
          workspaceProfiles.find((p) => p.uuid === toSave.uuid)?.identity?.libraryPath,
        ),
      );
      saved();
      navigate(`/profiles/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  const imports = draft.imports;
  const importSearchItems: SearchItem[] = [
    ...workspaceCatalogs.map((c): SearchItem => ({
      id: c.uuid,
      title: c.artifact.metadata.title,
      badge: [c.origin, importGate.markerFor(c.uuid)].filter(Boolean).join(' · '),
    })),
    ...workspaceProfiles
      .filter(
        (p) =>
          p.uuid !== draftUuid && !wouldCreateProfileCycle(draftUuid, p.uuid, workspaceProfiles),
      )
      .map((p): SearchItem => ({
        id: p.uuid,
        title: p.artifact.metadata.title,
        badge: [p.origin, importGate.markerFor(p.uuid)].filter(Boolean).join(' · '),
      })),
  ];
  // Library path of the stored profile (base for BSI's relative rlinks, ADR-0054).
  const baseLibraryPath = workspaceProfiles.find((p) => p.uuid === draft.uuid)?.identity?.libraryPath;
  const unresolvedCount = unresolvedProfileImportHrefs(
    imports,
    draft.backMatter,
    workspaceCatalogs,
    workspaceProfiles,
    baseLibraryPath,
  ).length;
  /** Resolve import `index` in the draft (saved with the profile, ADR-0054 §3). */
  const bindImport = (index: number, bind: ReferenceBinder) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.imports[index]!.href = bind(next);
      return next;
    });
    setRefreshKey((k) => k + 1);
  };
  const setParameters = draft.modify?.setParameters ?? [];
  const effective = resolveProfileEffectiveControls(draft, workspaceCatalogs, workspaceProfiles);
  const unknownTailoring = unresolvedTailoring(draft, effective.untailoredControlsById);
  /** Applies a pure tailoring helper (ADR-0047 §6) to the current draft. */
  const updateWith = (fn: (p: Profile) => Profile) => setDraft((prev) => (prev ? fn(prev) : prev));

  // A prerequisite another import brings is not missing, and one this import excludes is left out on purpose (ADR-0097 §11).
  const lookUpControl = (id: string) => [...catalogControlsByUuid.values()].find((controls) => controls.has(id))?.get(id);
  const broughtElsewhere = (index: number) =>
    imports.flatMap((imp, i) =>
      i === index ? [] : [...resolveProfileImportControls(imp, draft, workspaceCatalogs, workspaceProfiles).controlsById.keys()],
    );
  const prerequisitesOf = (index: number, source: Map<string, Control>) => {
    const { includeControls, excludeControls } = imports[index]!;
    const excluded = excludeControls?.[0]?.withIds ?? [];
    const elsewhere = broughtElsewhere(index);
    const selected = new Set(includeControls?.[0]?.withIds ?? []);
    for (const id of excluded) selected.delete(id);
    return missingPrerequisites(selected, source, new Set([...elsewhere, ...excluded]), lookUpControl);
  };

  /** The other way round: excluded, though a control that stays requires them (ADR-0097 §13). */
  const excludedRequiredOf = (index: number, source: Map<string, Control>) => {
    const { includeAll, includeControls, excludeControls } = imports[index]!;
    const included = includeAll ? 'all' : new Set(includeControls?.[0]?.withIds ?? []);
    const excluded = new Set(excludeControls?.[0]?.withIds ?? []);
    return { addable: excludedPrerequisites(included, excluded, source, new Set(broughtElsewhere(index))), unavailable: [] };
  };

  const renderImports = () => (
    <fieldset>
      <legend>{t('profile_imports_heading', { count: imports.length })}</legend>
      {unresolvedCount > 0 && (
        <p
          role="status"
          data-testid="profile-imports-unresolved-banner"
          style={{ color: 'var(--color-warning, #a15c00)' }}
        >
          <Icon name="warning" /> {t('profile_imports_unresolved_banner', { count: unresolvedCount })}
        </p>
      )}
      <ul data-testid="profile-imports-list">
        {imports.map((imp, i) => {
          const resolved = resolveProfileImportSource(
            imp,
            draft.backMatter,
            workspaceCatalogs,
            workspaceProfiles,
            baseLibraryPath,
          );
          // A profile-sourced import's checklist universe is *that* profile's own effective
          // control set, recursively resolved through its own imports (T-206, ADR-0032 §5) —
          // same shape a catalog-sourced universe already has, so the same
          // <ControlSelectionChecklist> renders either way instead of falling back to a plain
          // comma-separated text field.
          const nestedResolution =
            resolved?.type === 'profile'
              ? resolveProfileEffectiveControls(
                  resolved.item.artifact,
                  workspaceCatalogs,
                  workspaceProfiles,
                )
              : undefined;
          const controlsById =
            resolved?.type === 'catalog'
              ? catalogControlsByUuid.get(resolved.item.uuid)
              : nestedResolution?.controlsById;
          const mode: 'all' | 'byId' = imp.includeAll ? 'all' : 'byId';
          return (
            <li
              key={`${imp.href}-${i}`}
              className="collapsible-section"
              data-testid="profile-import-item"
            >
              {resolved ? (
                <span data-testid="profile-import-source">
                  <Icon name={resolved.type === 'catalog' ? 'catalog' : 'profile'} />{' '}
                  <Link
                    to={
                      resolved.type === 'catalog'
                        ? `/catalogs/${resolved.item.uuid}`
                        : `/profiles/${resolved.item.uuid}`
                    }
                  >
                    {resolved.item.artifact.metadata.title}
                  </Link>
                </span>
              ) : (
                <>
                  <span data-testid="profile-import-unresolved" title={imp.href}>
                    <Icon name="warning" /> {t('profile_imports_unresolved')}
                  </span>{' '}
                  <ResolveReferenceButton
                    testId="profile-import-resolve"
                    href={imp.href}
                    backMatter={draft.backMatter}
                    baseLibraryPath={baseLibraryPath}
                    targetTypes={['catalog', 'profile']}
                    onBind={(bind) => bindImport(i, bind)}
                    exclude={(r) => r.type === 'profile' && wouldCreateProfileCycle(draft.uuid, r.uuid, workspaceProfiles)}
                    admit={async (r) => {
                      if (r.type === 'profile' && wouldCreateProfileCycle(draft.uuid, r.uuid, workspaceProfiles)) {
                        return t('profile_imports_cycle_error');
                      }
                      return (await importGate.admit(r)) ? true : t('resolve_ref_blocked');
                    }}
                  />
                </>
              )}{' '}
              <button
                type="button"
                aria-label={t('profile_imports_remove_aria', {
                  title: resolved?.item.artifact.metadata.title ?? imp.href,
                })}
                data-testid="profile-import-remove"
                onClick={() => removeImport(i)}
              >
                <Icon name="delete" /> {t('profile_imports_remove_button')}
              </button>
              <div className="collapsible-body">
                <label>
                  <input
                    type="radio"
                    name={`import-mode-${i}`}
                    checked={mode === 'all'}
                    onChange={() => setImportMode(i, 'all')}
                    data-testid="profile-import-mode-all"
                  />{' '}
                  {t('profile_imports_mode_all')}
                </label>{' '}
                <label>
                  <input
                    type="radio"
                    name={`import-mode-${i}`}
                    checked={mode === 'byId'}
                    onChange={() => setImportMode(i, 'byId')}
                    data-testid="profile-import-mode-by-id"
                  />{' '}
                  {t('profile_imports_mode_by_id')}
                </label>
                {nestedResolution?.hasUnresolved && (
                  <p data-testid="profile-import-nested-unresolved-hint">
                    <small><Icon name="warning" /> {t('profile_imports_nested_unresolved_hint')}</small>
                  </p>
                )}
                {mode === 'byId' &&
                  (controlsById ? (
                    <ControlSelectionChecklist
                      controlsById={controlsById}
                      selectedIds={new Set(imp.includeControls?.[0]?.withIds ?? [])}
                      onChange={(ids) => setIncludeIds(i, ids)}
                      prerequisites={prerequisitesOf(i, controlsById)}
                      dataTestId="profile-import-include-checklist"
                    />
                  ) : (
                    <Field label={t('profile_imports_ids_text_label')} hint={t('profile_imports_ids_text_hint')}>
                      <input
                        data-testid="profile-import-include-text"
                        value={(imp.includeControls?.[0]?.withIds ?? []).join(', ')}
                        onChange={(e) => setIncludeIdsText(i, e.target.value)}
                      />
                    </Field>
                  ))}
                <p>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!imp.excludeControls}
                      onChange={(e) => toggleExclude(i, e.target.checked)}
                      data-testid="profile-import-exclude-toggle"
                    />{' '}
                    {t('profile_imports_exclude_toggle')}
                  </label>
                </p>
                {imp.excludeControls &&
                  (controlsById ? (
                    <ControlSelectionChecklist
                      controlsById={controlsById}
                      selectedIds={new Set(imp.excludeControls[0]?.withIds ?? [])}
                      onChange={(ids) => setExcludeIds(i, ids)}
                      dataTestId="profile-import-exclude-checklist"
                      prerequisites={excludedRequiredOf(i, controlsById)}
                      excluding
                      offerWithdrawn
                    />
                  ) : (
                    <Field label={t('profile_imports_ids_text_label')} hint={t('profile_imports_ids_text_hint')}>
                      <input
                        data-testid="profile-import-exclude-text"
                        value={(imp.excludeControls[0]?.withIds ?? []).join(', ')}
                        onChange={(e) => setExcludeIdsText(i, e.target.value)}
                      />
                    </Field>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
        <div className="fields fields--bar">
      <Field label={t('profile_imports_add_label')}>
        <EntitySearchField
          ariaLabel={t('profile_imports_add_aria')}
          dataTestId="profile-import-picker"
          items={importSearchItems}
          value={importPick}
          onChange={setImportPick}
        />
      </Field>
      <button type="button" data-testid="profile-import-add" onClick={() => void addImport()}>
        <Icon name="add" /> {t('profile_imports_add_label')}
      </button>
        </div>
      {importError && (
        <p role="alert" data-testid="profile-import-error">
          <Icon name="warning" /> {importError}
        </p>
      )}
      {importGate.notice}
    </fieldset>
  );

  const renderSetParameters = () => (
    <fieldset>
      <legend>{t('profile_set_parameters_heading', { count: setParameters.length })}</legend>
      <ul data-testid="profile-set-parameters-list">
        {setParameters.map((sp, i) => (
          <li key={spKeys[i] ?? i} data-testid="profile-set-parameter">
            <input
              aria-label={t('ci_param_id_aria')}
              placeholder={t('ci_param_id_placeholder')}
              data-testid="profile-sp-param-id"
              value={sp.paramId}
              onChange={(e) => patchSetParameter(i, { paramId: e.target.value })}
            />{' '}
            <CommaListInput
              value={sp.values ?? []}
              onChange={(values) => patchSetParameter(i, { values })}
              ariaLabel={t('ci_param_values_aria')}
              placeholder={t('ci_param_values_placeholder')}
              testId="profile-sp-values"
            />{' '}
            {unknownTailoring.setParameterIds.includes(sp.paramId) && sp.paramId && (
              <small data-testid="profile-sp-unresolved" title={t('modify_sp_unresolved_title')}>
                <Icon name="warning" /> {t('modify_sp_unresolved')}
              </small>
            )}{' '}
            <button
              type="button"
              data-testid="profile-sp-remove"
              onClick={() => removeSetParameter(i)}
            >
              <Icon name="delete" /> {t('ci_remove_set_parameter')}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" data-testid="profile-sp-add" onClick={addSetParameter}>
        <Icon name="add" /> {t('profile_set_parameters_add')}
      </button>
    </fieldset>
  );

  return (
    <main data-testid="profile-editor">
      <p>
        <Link to="/profiles">← {t('landing_feature_profiles')}</Link>
      </p>
      <h1>
        <Icon name={isNew ? 'add' : 'edit'} /> {t(isNew ? 'profile_new' : 'profile_edit_heading')}
      </h1>

      <ArtifactTabs
        type="profile"
        metadata={() => <MetadataEditor artifact={draft} onChange={update} scopeFields={PROFILE_SCOPE} />}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={update} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          { id: 'imports', label: t('tab_imports'), count: imports.length, render: renderImports },
          {
            id: 'grouping',
            label: t('tab_groups'),
            count: draft.merge?.custom?.groups?.length ?? 0,
            render: () => (
              <ProfileGroupsTab
                profile={draft}
                controlsById={effective.controlsById}
                update={updateWith}
              />
            ),
          },
          {
            id: 'modify',
            label: t('tab_modify'),
            count: setParameters.length + (draft.modify?.alters?.length ?? 0),
            render: () => (
              <ProfileModifyTab
                profile={draft}
                resolution={effective}
                update={updateWith}
                setParametersEditor={renderSetParameters()}
              />
            ),
          },
        ]}
      />

      <div>
        <button
          type="button"
          data-testid="save-profile"
          aria-describedby={draft.metadata.title.trim() ? undefined : titleRequired}
          onClick={() => void save()}
          disabled={saving}
        >
          <Icon name="save" /> {t('common_save')}
        </button>{' '}
        {!draft.metadata.title.trim() && <small id={titleRequired}>{t('profile_title_required')}</small>}
        <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
      </div>
    </main>
  );
}
