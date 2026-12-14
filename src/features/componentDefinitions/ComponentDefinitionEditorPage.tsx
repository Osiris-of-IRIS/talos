// Component-definition editor (create + edit), tabbed like the read page (ADR-0047): Metadata · Imports ·
// Components · Capabilities (read-only) · Back-Matter. Decision IDs: ADR-0003, ADR-0015, ADR-0047 (feature IMPL-001, T-101).
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { CapabilitiesView } from './CapabilitiesView';
import { useDraftCompliance } from '@/features/shared/compliance/useCompliance';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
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
import { componentTypeOptions } from '@/models/componentTypes';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { DatalistInput } from '@/shared/DatalistInput';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { ensureArtifactResource } from '@/models/backMatter';
import { useWorkspaceComponentDefinitions } from '@/features/shared/useWorkspaceComponentDefinitions';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import {
  resolveImport,
  wouldCreateCycle,
  unresolvedImportHrefs,
} from '@/data/componentImportResolution';
import { syncUnresolvedReferences } from '@/data/unresolvedReferences';
import { useSeedDefaultCreator } from '@/features/shared/useSeedDefaultCreator';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';

const repo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');

export function ComponentDefinitionEditorPage() {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const catalogIndex = useCatalogIndex();
  const isNew = !uuid;
  const [draft, setDraft] = useState<ComponentDefinition | null>(
    isNew ? createBlankComponentDefinition() : null,
  );
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  // Which components render their full editor vs. a collapsed summary row (item 2). A newly
  // added component auto-opens; an existing/loaded one starts collapsed.
  const expanded = useExpandedSet();
  const [cdefsKey, setCdefsKey] = useState(0);
  const workspaceComponentDefs = useWorkspaceComponentDefinitions(cdefsKey);
  const [importPick, setImportPick] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  // Per-row pending pick for the inline "resolve a dangling import" picker (T-105), keyed by
  // import index — independent of importPick, which is only for the add-new-import picker.
  const [resolvePicks, setResolvePicks] = useState<Record<number, string>>({});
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
      return next;
    });
    expanded.collapse(removedUuid);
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

  /** Resolve a dangling import in place (T-105): rewrite its href to point at the picked
   * workspace target via a back-matter resource, preserving remarks — same cycle guard as adding
   * a fresh import. Once resolved, the next save() clears it from the unresolvedReferences store
   * (unresolvedImportHrefs no longer lists it). */
  async function resolveDanglingImport(idx: number) {
    const targetUuid = resolvePicks[idx]?.trim();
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
      next.importComponentDefinitions![idx]!.href = `#${resourceUuid}`;
      return next;
    });
    setResolvePicks((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
    setImportError(null);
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
      toSave.metadata.lastModified = new Date().toISOString();
      if (isNew) {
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
            ⚠️ {t('cdef_imports_unresolved_banner', { count: unresolvedCount })}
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
                    ⚠️ {t('cdef_imports_unresolved')}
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
                    <label>
                      {t('cdef_imports_resolve_label')}
                      <EntitySearchField
                        ariaLabel={t('cdef_imports_resolve_aria', { href: imp.href })}
                        dataTestId="cdef-import-resolve-picker"
                        items={importSearchItems}
                        value={resolvePicks[i] ?? ''}
                        onChange={(v) => setResolvePicks((prev) => ({ ...prev, [i]: v }))}
                      />
                    </label>{' '}
                    <button
                      type="button"
                      data-testid="cdef-import-resolve"
                      onClick={() => void resolveDanglingImport(i)}
                    >
                      ✓ {t('cdef_imports_resolve_button')}
                    </button>{' '}
                    <ResolveReferenceButton
                      testId="cdef-import-resolve-dialog"
                      href={imp.href}
                      backMatter={draft.backMatter}
                      targetTypes={['componentDefinition']}
                      onBind={(bind) => {
                        // In the draft; saved with the component definition (ADR-0054 §3).
                        const next = structuredClone(draft);
                        next.importComponentDefinitions![i]!.href = bind(next);
                        update(next);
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
                  🗑️ {t('cdef_imports_remove_button')}
                </button>
              </li>
            );
          })}
        </ul>
        <label>
          {t('cdef_imports_add_label')}
          <EntitySearchField
            ariaLabel={t('cdef_imports_add_aria')}
            dataTestId="cdef-import-picker"
            items={importSearchItems}
            value={importPick}
            onChange={setImportPick}
          />
        </label>{' '}
        <button type="button" data-testid="cdef-import-add" onClick={() => void addImport()}>
          ➕ {t('cdef_imports_add_label')}
        </button>
        {importError && (
          <p role="alert" data-testid="cdef-import-error">
            ⚠️ {importError}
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
                  <label>
                    {t('md_title_label')}
                    <input
                      aria-label={t('cdef_field_component_title')}
                      data-testid="component-title"
                      value={c.title}
                      onChange={(e) => patchComponent(i, (cc) => (cc.title = e.target.value))}
                    />
                  </label>
                  <label>
                    {t('cdef_component_type_label')}
                    <DatalistInput
                      ariaLabel={t('cdef_component_type_aria')}
                      dataTestId="component-type"
                      listId={`component-type-options-${c.uuid}`}
                      options={componentTypeOptions(t)}
                      value={c.type}
                      onChange={(v) => patchComponent(i, (cc) => (cc.type = v))}
                    />
                  </label>
                  <label>
                    {t('common_description')}
                    <MarkupEditor
                      dataTestId="component-description"
                      ariaLabel={t('cdef_field_component_description')}
                      rows={5}
                      value={c.description}
                      onChange={(v) => patchComponent(i, (cc) => (cc.description = v))}
                    />
                  </label>
                  <ControlImplementationsEditor
                    value={c}
                    onChange={(next) => patchComponent(i, (cc) => Object.assign(cc, next))}
                    catalogIndex={catalogIndex}
                    backMatter={draft.backMatter}
                    onEnsureSource={ensureSource}
                    admitSource={admitSource}
                    sourceMarker={sourceGate.markerFor}
                    sourceNotice={sourceGate.notice}
                  />
                  <button
                    type="button"
                    aria-label={t('cdef_remove_component_aria', { title: c.title })}
                    onClick={() => removeComponent(i)}
                  >
                    🗑️ {t('cdef_remove_component_button')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <button type="button" data-testid="add-component" onClick={addComponent}>
          ➕ {t('cdef_add_component')}
        </button>
      </fieldset>
    </>
  );

  return (
    <main data-testid="compdef-editor">
      <p>
        <Link to="/component-definitions">← {t('landing_feature_component_definitions')}</Link>
      </p>
      <h1>{isNew ? `➕ ${t('cdef_new')}` : `✎ ${t('cdef_edit_heading')}`}</h1>

      <ArtifactTabs
        type="componentDefinition"
        metadata={() => <MetadataEditor artifact={draft} onChange={update} />}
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
            render: () => <CapabilitiesView cd={draft} readOnlyNote />,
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
          💾 {t('common_save')}
        </button>{' '}
        {!draft.metadata.title.trim() && <small>{t('cdef_title_required')}</small>}
        <p data-testid="compliance-panel">
          <ComplianceBadge report={draftCompliance} title={draft.metadata.title} />{' '}
          <small>{t('compliance_panel_draft_note')}</small>
        </p>
      </div>
    </main>
  );
}
