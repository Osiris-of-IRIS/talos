// Component-definition editor (create + edit), tabbed like the read page (ADR-0047): Metadata · Imports ·
// Components · Capabilities · Back-Matter. Decision IDs: ADR-0003, ADR-0015, ADR-0047, ADR-0088, ADR-0089 (feature IMPL-001, T-101).
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { CapabilitiesEditor } from './CapabilitiesEditor';
import { ReferenceCatalogField } from './ReferenceCatalogField';
import { COMPONENT_DEFINITION_SCOPE } from '@/models/scopeProps';
import { useDraftCompliance } from '@/features/shared/compliance/useCompliance';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { ControlImplementationsEditor } from './ControlImplementationsEditor';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { createBlankComponentDefinition } from './blank';
import { applyResponsible } from '@/models/responsible';
import { ResponsibleField } from '@/features/shared/responsible/ResponsibleField';
import { componentTypeOptions } from '@/models/componentTypes';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { DatalistInput } from '@/shared/DatalistInput';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { ensureArtifactResource } from '@/models/backMatter';
import { useWorkspaceComponentDefinitions } from '@/features/shared/useWorkspaceComponentDefinitions';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import type { ReferenceBinder } from '@/features/shared/references/binding';
import {
  resolveImport,
  wouldCreateCycle,
  unresolvedImportHrefs,
} from '@/data/componentImportResolution';
import { syncUnresolvedReferences } from '@/data/unresolvedReferences';
import { useSeedDefaultCreator } from '@/features/shared/useSeedDefaultCreator';
import type { Capability, ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import { stampNew } from '@/models/documentVersion';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const repo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');

export function ComponentDefinitionEditorPage() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [catalogIndexKey, setCatalogIndexKey] = useState(0);
  const catalogIndex = useCatalogIndex(catalogIndexKey);
  const isNew = !uuid;
  const [draft, setDraft] = useState<ComponentDefinition | null>(
    isNew ? createBlankComponentDefinition() : null,
  );
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  // Which components render their full editor vs. a collapsed summary row (item 2). A newly
  // added component auto-opens; an existing/loaded one starts collapsed.
  const expanded = useExpandedSet();
  const [cdefsKey, setCdefsKey] = useState(0);
  const workspaceComponentDefs = useWorkspaceComponentDefinitions(cdefsKey);
  const [importPick, setImportPick] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  // Per-row pending pick for the inline "resolve a dangling import" picker (T-105), keyed by
  // import index — independent of importPick, which is only for the add-new-import picker.
  useSeedDefaultCreator(isNew, setDraft);
  // Live OSCAL compliance of the unsaved draft, debounced (ADR-0040) — never blocks editing or saving.
  const draftCompliance = useDraftCompliance('componentDefinition', draft);
  // Compliance gate (ADR-0040): imports (G5) and control-implementation sources (G6) must be
  // OSCAL-compliant artifacts.
  const workspaceCatalogs = useWorkspaceCatalogs();
  const workspaceProfiles = useWorkspaceProfiles();
  const importGate = useInputGate(workspaceComponentDefs, 'cdef-import');
  const sourceCandidates = [...workspaceCatalogs, ...workspaceProfiles];
  const sourceGate = useInputGate(sourceCandidates, 'cdef-control-implementation-source');
  async function admitSource(uuid: string): Promise<boolean> {
    const record = sourceCandidates.find((r) => r.uuid === uuid);
    // A source that is not a workspace artifact (free text, a library path) is not an input TALOS reads.
    return record ? sourceGate.admit(record) : true;
  }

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
          <Link to="/component-definitions">← {t('landing_feature_component_definitions')}</Link>
        </p>
        <p role="alert">{t('cdef_not_found')}</p>
      </main>
    );
  }
  if (!draft) return <main>{t('common_loading')}</main>;

  // All draft mutations use the functional setState form (prev => next) — not direct values —
  // so that when a single event handler triggers multiple updates in sequence (e.g. ensuring a
  // back-matter resource, then patching a component field), each update composes on top of the
  // previous one instead of racing against a stale `draft` closure and silently clobbering it.
  function update(next: ComponentDefinition) {
    setDraft(next);
  }

  function addComponent() {
    const c: DefinedComponent = {
      uuid: globalThis.crypto.randomUUID(),
      type: 'software',
      title: 'New component',
      description: '',
    };
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      (next.components ??= []).push(c);
      return next;
    });
    expanded.expand(c.uuid);
  }

  function patchComponent(idx: number, mutator: (c: DefinedComponent) => void) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      mutator(next.components![idx]!);
      return next;
    });
  }

  function removeComponent(idx: number) {
    const removedUuid = draft!.components![idx]!.uuid;
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.components!.splice(idx, 1);
      // A capability cannot build on a component that is gone.
      for (const c of next.capabilities ?? []) {
        const left = c.incorporatesComponents?.filter((ic) => ic.componentUuid !== removedUuid);
        if (left?.length) c.incorporatesComponents = left;
        else delete c.incorporatesComponents;
      }
      return next;
    });
    expanded.collapse(removedUuid);
  }

  function patchCapabilities(change: (list: Capability[]) => Capability[]) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const list = change(next.capabilities ?? []);
      if (list.length > 0) next.capabilities = list;
      else delete next.capabilities;
      return next;
    });
  }

  function patchCapability(uuid: string, change: (c: Capability) => void) {
    patchCapabilities((list) => {
      const capability = list.find((c) => c.uuid === uuid);
      if (capability) change(capability);
      return list;
    });
  }

  function requirementCount(c: DefinedComponent): number {
    return (c.controlImplementations ?? []).reduce(
      (sum, ci) => sum + ci.implementedRequirements.length,
      0,
    );
  }

  /** Ensures a back-matter resource identifying a picked catalog or profile (T-205) and returns
   * `#<resourceUuid>` (item 5). */
  function ensureSource(sourceUuid: string, sourceTitle: string): string {
    const existing = draft!.backMatter?.resources?.find((r) =>
      r.documentIds?.some((d) => d.identifier === sourceUuid),
    );
    const resourceUuid = existing?.uuid ?? globalThis.crypto.randomUUID();
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      ensureArtifactResource(next, sourceUuid, sourceTitle, resourceUuid);
      return next;
    });
    return `#${resourceUuid}`;
  }

  /** Add an import of the picked workspace component-definition (ADR-0014): rejects a self-import
   * or a cycle before committing, then references the target via a back-matter resource
   * (never the target's own uuid directly). */
  async function addImport() {
    const targetUuid = importPick.trim();
    if (!targetUuid) return;
    if (wouldCreateCycle(draft!.uuid, targetUuid, workspaceComponentDefs)) {
      setImportError(t('cdef_imports_cycle_error'));
      return;
    }
    const target = workspaceComponentDefs.find((w) => w.uuid === targetUuid);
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
      (next.importComponentDefinitions ??= []).push({ href: `#${resourceUuid}` });
      return next;
    });
    setImportPick('');
    setImportError(null);
  }

  /** Apply a resolved control-implementation source to the draft's back-matter (ADR-0054 §3) and
   * return the href the source must hold. The binder runs once, on a copy, so the resource uuid it
   * creates is the one returned. */
  function bindSource(bind: ReferenceBinder): string {
    const holder = { backMatter: structuredClone(draft!.backMatter) };
    const href = bind(holder);
    setDraft((prev) => (prev ? { ...structuredClone(prev), backMatter: holder.backMatter } : prev));
    setCatalogIndexKey((k) => k + 1);
    return href;
  }

  function removeImport(idx: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.importComponentDefinitions!.splice(idx, 1);
      return next;
    });
  }

  function patchImportRemarks(idx: number, remarks: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.importComponentDefinitions![idx]!.remarks = remarks;
      return next;
    });
  }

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
          type: 'componentDefinition',
          origin: 'user',
          artifact: toSave,
        });
      } else {
        await repo().update(toSave.uuid, toSave);
      }
      // Never silently drop a dangling import (ADR-0014) — record it for a later resolve pass.
      await syncUnresolvedReferences(
        toSave.uuid,
        'componentDefinitions',
        'import-component-definition',
        unresolvedImportHrefs(
          toSave.importComponentDefinitions,
          toSave.backMatter,
          workspaceComponentDefs,
        ),
      );
      saved();
      navigate(`/component-definitions/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  const components = draft.components ?? [];
  const imports = draft.importComponentDefinitions ?? [];
  const importSearchItems: SearchItem[] = workspaceComponentDefs
    .filter(
      (w) => w.uuid !== draft.uuid && !wouldCreateCycle(draft.uuid, w.uuid, workspaceComponentDefs),
    )
    .map((w) => ({
      id: w.uuid,
      title: w.artifact.metadata.title,
      badge: [w.origin, importGate.markerFor(w.uuid)].filter(Boolean).join(' · '),
    }));
  const unresolvedCount = unresolvedImportHrefs(
    imports,
    draft.backMatter,
    workspaceComponentDefs,
  ).length;

  const implementationsContext = {
    catalogIndex,
    backMatter: draft.backMatter,
    onEnsureSource: ensureSource,
    admitSource,
    onBindSource: bindSource,
    sourceMarker: sourceGate.markerFor,
    sourceNotice: sourceGate.notice,
  };
  const componentOptions = [
    ...components,
    ...imports.flatMap((imp) => resolveImport(imp, draft.backMatter, workspaceComponentDefs)?.artifact.components ?? []),
  ].map(({ uuid, title }) => ({ uuid, title }));

  const renderImports = () => (
    <>
      <fieldset>
        <legend>{t('cdef_imports_heading', { count: imports.length })}</legend>
        {unresolvedCount > 0 && (
          <p
            role="status"
            data-testid="cdef-imports-unresolved-banner"
            style={{ color: 'var(--color-warning, #a15c00)' }}
          >
            <Icon name="warning" /> {t('cdef_imports_unresolved_banner', { count: unresolvedCount })}
          </p>
        )}
        <ul data-testid="cdef-imports-list">
          {imports.map((imp, i) => {
            const resolved = resolveImport(imp, draft.backMatter, workspaceComponentDefs);
            return (
              <li key={`${imp.href}-${i}`} data-testid="cdef-import-item">
                {resolved ? (
                  <Link to={`/component-definitions/${resolved.uuid}`}>
                    {resolved.artifact.metadata.title}
                  </Link>
                ) : (
                  <span data-testid="cdef-import-unresolved" title={imp.href}>
                    <Icon name="warning" /> {t('cdef_imports_unresolved')}
                  </span>
                )}{' '}
                <input
                  aria-label={t('cdef_imports_remarks_label')}
                  placeholder={t('cdef_imports_remarks_label')}
                  data-testid="cdef-import-remarks"
                  value={imp.remarks ?? ''}
                  onChange={(e) => patchImportRemarks(i, e.target.value)}
                />{' '}
                {!resolved && (
                  <>
                    {/* T-105's in-place resolve, now through the shared dialog (ADR-0054 §2): same
                        self/cycle filter and compliance gate as adding an import. */}
                    <ResolveReferenceButton
                      testId="cdef-import-resolve"
                      href={imp.href}
                      backMatter={draft.backMatter}
                      targetTypes={['componentDefinition']}
                      exclude={(r) => wouldCreateCycle(draft.uuid, r.uuid, workspaceComponentDefs)}
                      admit={async (r) => {
                        if (wouldCreateCycle(draft.uuid, r.uuid, workspaceComponentDefs)) return t('cdef_imports_cycle_error');
                        return (await importGate.admit(r)) ? true : t('resolve_ref_blocked');
                      }}
                      onBind={(bind) => {
                        // In the draft; saved with the component definition (ADR-0054 §3).
                        const next = structuredClone(draft);
                        next.importComponentDefinitions![i]!.href = bind(next);
                        update(next);
                        setImportError(null);
                        setCdefsKey((k) => k + 1);
                      }}
                    />{' '}
                  </>
                )}
                <button
                  type="button"
                  aria-label={t('cdef_imports_remove_aria', {
                    title: resolved?.artifact.metadata.title ?? imp.href,
                  })}
                  data-testid="cdef-import-remove"
                  onClick={() => removeImport(i)}
                >
                  <Icon name="delete" /> {t('cdef_imports_remove_button')}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="fields fields--bar">
        <Field label={t('cdef_imports_add_label')}>
          <EntitySearchField
            ariaLabel={t('cdef_imports_add_aria')}
            dataTestId="cdef-import-picker"
            items={importSearchItems}
            value={importPick}
            onChange={setImportPick}
          />
        </Field>
        <button type="button" data-testid="cdef-import-add" onClick={() => void addImport()}>
          <Icon name="add" /> {t('cdef_imports_add_label')}
        </button>
        </div>
        {importError && (
          <p role="alert" data-testid="cdef-import-error">
            <Icon name="warning" /> {importError}
          </p>
        )}
        {importGate.notice}
      </fieldset>
    </>
  );
  const renderComponents = () => (
    <>
      <fieldset>
        <legend>{t('compdef_components_count', { count: components.length })}</legend>
        {components.map((c, i) => {
          const isOpen = expanded.isExpanded(c.uuid);
          const reqCount = requirementCount(c);
          return (
            <div key={c.uuid} className="collapsible-section" data-testid="compdef-edit-component">
              <button
                type="button"
                className="collapsible-toggle"
                data-testid="compdef-component-summary"
                aria-expanded={isOpen}
                aria-label={t(
                  isOpen ? 'cdef_component_collapse_aria' : 'cdef_component_expand_aria',
                  {
                    title: c.title,
                  },
                )}
                onClick={() => expanded.toggle(c.uuid)}
              >
                {isOpen ? '▾' : '▸'} {c.title} <small>[{c.type}]</small>{' '}
                <small>· {t('cdef_component_requirements_count', { count: reqCount })}</small>
              </button>
              {isOpen && (
                <div className="collapsible-body" data-testid="compdef-component-body">
                  <div className="fields">
                  <Field label={t('md_title_label')}>
                    <input
                      aria-label={t('cdef_field_component_title')}
                      data-testid="component-title"
                      value={c.title}
                      onChange={(e) => patchComponent(i, (cc) => (cc.title = e.target.value))}
                    />
                  </Field>
                  <Field label={t('cdef_component_type_label')} hint={t('cdef_component_type_hint')}>
                    <DatalistInput
                      ariaLabel={t('cdef_component_type_aria')}
                      dataTestId="component-type"
                      listId={`component-type-options-${c.uuid}`}
                      options={componentTypeOptions(t)}
                      value={c.type}
                      onChange={(v) => patchComponent(i, (cc) => (cc.type = v))}
                    />
                  </Field>
                  </div>
                  <Field label={t('common_description')} composite wide>
                    <MarkupEditor
                      dataTestId="component-description"
                      ariaLabel={t('cdef_field_component_description')}
                      rows={5}
                      value={c.description}
                      onChange={(v) => patchComponent(i, (cc) => (cc.description = v))}
                    />
                  </Field>
                  <Field label={t('resp_heading')} composite wide>
                    <ResponsibleField
                      testId="component-responsible"
                      form="roles"
                      place="component"
                      subject={c.title}
                      metadata={draft.metadata}
                      value={c.responsibleRoles}
                      onChange={(change) =>
                        update(
                          applyResponsible(
                            draft,
                            (d) => d.components![i]!.responsibleRoles,
                            (d, list) => {
                              if (list) d.components![i]!.responsibleRoles = list;
                              else delete d.components![i]!.responsibleRoles;
                            },
                            change,
                          ),
                        )
                      }
                    />
                  </Field>
                  <ControlImplementationsEditor
                    value={c}
                    onChange={(next) => patchComponent(i, (cc) => Object.assign(cc, next))}
                    {...implementationsContext}
                  />
                  <button
                    type="button"
                    aria-label={t('cdef_remove_component_aria', { title: c.title })}
                    onClick={() => removeComponent(i)}
                  >
                    <Icon name="delete" /> {t('cdef_remove_component_button')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <button type="button" data-testid="add-component" onClick={addComponent}>
          <Icon name="add" /> {t('cdef_add_component')}
        </button>
      </fieldset>
    </>
  );

  return (
    <main data-testid="compdef-editor">
      <p>
        <Link to="/component-definitions">← {t('landing_feature_component_definitions')}</Link>
      </p>
      <h1>
        <Icon name={isNew ? 'add' : 'edit'} /> {t(isNew ? 'cdef_new' : 'cdef_edit_heading')}
      </h1>

      <ArtifactTabs
        type="componentDefinition"
        metadata={() => <MetadataEditor artifact={draft} onChange={update} scopeFields={COMPONENT_DEFINITION_SCOPE} scopeExtra={<ReferenceCatalogField cd={draft} onChange={update} />} />}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={update} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          { id: 'imports', label: t('tab_imports'), count: imports.length, render: renderImports },
          {
            id: 'components',
            label: t('tab_components'),
            count: components.length,
            render: renderComponents,
          },
          {
            id: 'capabilities',
            label: t('tab_capabilities'),
            count: draft.capabilities?.length ?? 0,
            render: () => (
              <CapabilitiesEditor
                capabilities={draft.capabilities ?? []}
                components={componentOptions}
                onAdd={(c) => patchCapabilities((list) => [...list, c])}
                onChange={patchCapability}
                onRemove={(uuid) => patchCapabilities((list) => list.filter((c) => c.uuid !== uuid))}
                renderImplementations={(capability) => (
                  <ControlImplementationsEditor
                    value={capability}
                    onChange={(next) => patchCapability(capability.uuid, (c) => Object.assign(c, next))}
                    {...implementationsContext}
                  />
                )}
              />
            ),
          },
        ]}
      />

      <div>
        <button
          type="button"
          data-testid="save-compdef"
          onClick={() => void save()}
          disabled={saving}
        >
          <Icon name="save" /> {t('common_save')}
        </button>{' '}
        {!draft.metadata.title.trim() && <small>{t('cdef_title_required')}</small>}
        <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
      </div>
    </main>
  );
}
