/**
 * System-implementation editor: components are imported (copied) from workspace
 * component-definitions, never authored from scratch (supervisor decision) — this keeps
 * by-components referencing real, catalogued components. The one exception is the `this-system`
 * component TALOS seeds into new SSPs when the user setting is on (ADR-0023 amendment, ADR-0041);
 * it is marked as such here and can be edited or removed like any other component. Each import is tracked (provenance +
 * content-hash snapshot props, ADR-0023) so drift from the source is surfaced as a Δ staleness
 * badge (ADR-0011), with a one-click refresh. Deferred: users, inventory-items.
 * Decision IDs: ADR-0003, ADR-0017, ADR-0023, ADR-0041, ADR-0063.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { DatalistInput } from '@/shared/DatalistInput';
import {
  refreshComponentFromSource,
  componentStaleness,
  getComponentProvenance,
} from './componentImport';
import { componentSourceRecord } from '@/data/componentSource';
import { ComponentDefinitionReferences } from './ComponentDefinitionReferences';
import { ApplyToControl } from './ApplyToControl';
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';
import { SYSTEM_STATUS_STATES } from '@/models/systemStatus';
import { isThisSystemComponent } from './thisSystem';
import type { PropagationScope, PropagationResult } from './propagateChange';
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import type { BackMatter, Metadata } from '@/models/oscalBase';
import type { OnResponsible } from '@/data/responsiblePlaces';
import { ResponsibleField } from '@/features/shared/responsible/ResponsibleField';
import type { SystemComponent, SystemImplementation, SystemSecurityPlan } from '@/models/ssp';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

const STATUS_OPTIONS = SYSTEM_STATUS_STATES.map((s) => ({ value: s.value, label: s.description }));

interface Props {
  value: SystemImplementation;
  onChange: (next: SystemImplementation) => void;
  /** Fired (in addition to onChange) when a component is removed, so the parent can cascade-clean by-components. */
  onComponentRemoved?: (componentUuid: string) => void;
  workspaceComponentDefs: StoredArtifact<ComponentDefinition>[];
  /** The SSP's back-matter: the components' `imported-from` links point into it (ADR-0063). */
  backMatter: BackMatter | undefined;
  /** Add a component to the SSP (component and back-matter resource); returns its uuid. */
  onImportComponent: (source: StoredArtifact<ComponentDefinition>, component: DefinedComponent) => string;
  /** For who is responsible (ADR-0099). */
  metadata: Metadata;
  onResponsible: OnResponsible;
  /** Change the SSP draft as a whole (a resolved component-definition reference). */
  onMutateSsp: (mutate: (draft: SystemSecurityPlan) => void) => void;
  /** The workspace's component-definitions changed (one was imported): load them again. */
  onComponentDefsChanged: () => void;
  /** "Apply to..." (T-512, ADR-0037) — see the matching doc comment on
   * `SspControlImplementationEditor`'s `applyToScopes` prop. */
  applyToScopes: PropagationScope[] | null;
  onApplyComponentImport?: (
    scope: PropagationScope,
    componentDefinitionUuid: string,
    component: DefinedComponent,
  ) => Promise<PropagationResult>;
}

export function SystemImplementationEditor({
  value,
  onChange,
  onComponentRemoved,
  workspaceComponentDefs,
  backMatter,
  onImportComponent,
  metadata,
  onResponsible,
  onMutateSsp,
  onComponentDefsChanged,
  applyToScopes,
  onApplyComponentImport,
}: Props) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  const [selectedCdUuid, setSelectedCdUuid] = useState('');
  const [selectedComponentUuid, setSelectedComponentUuid] = useState('');

  function patch(mutator: (draft: SystemImplementation) => void) {
    const draft = structuredClone(value);
    mutator(draft);
    onChange(draft);
  }

  // Compliance gate (ADR-0040, G2): components are imported — and refreshed or propagated — only
  // from OSCAL-compliant component-definitions.
  const cdGate = useGatedSelection(workspaceComponentDefs, selectedCdUuid, 'ssp-component-import');
  const selectedCd = workspaceComponentDefs.find((r) => r.uuid === selectedCdUuid);
  const importableComponents = cdGate.usable ? (selectedCd?.artifact.components ?? []) : [];

  /** The live source component-definition component an imported SystemComponent came from
   * (ADR-0023 provenance), for "Apply to..." — same lookup `refreshComponent` already does. */
  function resolveSource(sc: SystemComponent): { componentDefinitionUuid: string; component: DefinedComponent } | undefined {
    const prov = getComponentProvenance(sc);
    const cd = componentSourceRecord(sc, backMatter, workspaceComponentDefs);
    if (!cd || !cdGate.decisionFor(cd.uuid)?.usable) return undefined;
    const source = cd.artifact.components?.find((c) => c.uuid === prov?.componentUuid);
    return prov && source ? { componentDefinitionUuid: cd.uuid, component: source } : undefined;
  }

  function doImport() {
    const comp = importableComponents.find((c) => c.uuid === selectedComponentUuid);
    if (!selectedCd || !comp || !cdGate.usable) return;
    expanded.expand(onImportComponent(selectedCd, comp));
    setSelectedComponentUuid('');
  }

  function removeComponent(uuid: string) {
    patch((d) => {
      d.components = d.components.filter((c) => c.uuid !== uuid);
    });
    expanded.collapse(uuid);
    onComponentRemoved?.(uuid);
  }

  async function refreshComponent(idx: number) {
    const sc = value.components[idx]!;
    const prov = getComponentProvenance(sc);
    const cd = componentSourceRecord(sc, backMatter, workspaceComponentDefs);
    const source = cd?.artifact.components?.find((c) => c.uuid === prov?.componentUuid);
    if (!cd || !source) return;
    if (!(await cdGate.admit(cd))) return;
    patch((d) => {
      d.components[idx] = refreshComponentFromSource(sc, source);
    });
  }

  function patchComponent(idx: number, mutator: (c: SystemComponent) => void) {
    patch((d) => mutator(d.components[idx]!));
  }

  return (
    <div data-testid="system-implementation-editor">
      <fieldset>
        <legend>{t('si_import_legend')}</legend>
        {workspaceComponentDefs.length === 0 ? (
          <p data-testid="si-no-component-defs-hint">
            {t('si_no_component_defs_pre')}{' '}
            <Link to="/component-definitions">{t('landing_feature_component_definitions')}</Link>.
          </p>
        ) : (
          <>
            <select
              data-testid="si-cd-select"
              aria-label={t('si_cd_select_label')}
              value={selectedCdUuid}
              onChange={(e) => {
                setSelectedCdUuid(e.target.value);
                setSelectedComponentUuid('');
              }}
            >
              <option value="">{t('si_cd_select_placeholder')}</option>
              {workspaceComponentDefs.map((r) => (
                <option key={r.uuid} value={r.uuid}>
                  {r.artifact.metadata.title}
                  {cdGate.markerFor(r.uuid) && ` — ${cdGate.markerFor(r.uuid)}`}
                </option>
              ))}
            </select>
            <select
              data-testid="si-component-select"
              aria-label={t('si_component_select_label')}
              value={selectedComponentUuid}
              onChange={(e) => setSelectedComponentUuid(e.target.value)}
              disabled={!selectedCd}
            >
              <option value="">{t('si_component_select_placeholder')}</option>
              {importableComponents.map((c) => (
                <option key={c.uuid} value={c.uuid}>
                  {c.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="si-import"
              disabled={!selectedCdUuid || !selectedComponentUuid || !cdGate.usable}
              onClick={doImport}
            >
              <Icon name="download" /> {t('si_import_button')}
            </button>
            {cdGate.pending && <small> {t('gate_checking')}</small>}
            {cdGate.notice}
          </>
        )}
      </fieldset>

      <ComponentDefinitionReferences
        ssp={{ systemImplementation: value, backMatter }}
        componentDefinitions={workspaceComponentDefs}
        onImported={onComponentDefsChanged}
        admit={async (r) => ((await cdGate.admit(r)) ? true : t('resolve_ref_blocked'))}
        onBind={onMutateSsp}
      />

      <div data-testid="si-components-list">
        {value.components.map((c, idx) => {
          const isOpen = expanded.isExpanded(c.uuid);
          const staleness = componentStaleness(c, workspaceComponentDefs, backMatter);
          return (
            <div key={c.uuid} className="collapsible-section" data-testid="si-component">
              <button
                type="button"
                className="collapsible-toggle"
                data-testid="si-component-summary"
                aria-expanded={isOpen}
                onClick={() => expanded.toggle(c.uuid)}
              >
                {isOpen ? '▾' : '▸'} {c.title} <small>[{c.type}]</small>
                {isThisSystemComponent(c) && (
                  <small data-testid="si-component-this-system" title={t('si_this_system_title')}>
                    {' '}
                    {t('si_this_system_badge')}
                  </small>
                )}
                {staleness === 'stale' && (
                  <span data-testid="si-component-stale-badge" title={t('si_stale_title')}>
                    Δ {t('si_stale_label')}
                  </span>
                )}
                {staleness === 'missing' && (
                  <span data-testid="si-component-stale-badge" title={t('si_missing_title')}>
                    Δ {t('si_missing_label')}
                  </span>
                )}
              </button>
              {isOpen && (
                <div className="collapsible-body" data-testid="si-component-body">
                  <Field label={t('common_description')} composite wide>
                    <MarkupEditor
                      dataTestId="si-component-description"
                      ariaLabel={t('common_description')}
                      rows={5}
                      value={c.description}
                      onChange={(v) => patchComponent(idx, (cc) => (cc.description = v))}
                    />
                  </Field>
                  <Field label={t('sc_status_label')}>
                    <DatalistInput
                      dataTestId="si-component-status"
                      listId={`system-component-status-options-${c.uuid}`}
                      options={STATUS_OPTIONS}
                      value={c.status.state}
                      onChange={(v) => patchComponent(idx, (cc) => (cc.status.state = v))}
                    />
                  </Field>
                  <Field label={t('resp_heading')} composite wide>
                    <ResponsibleField
                      testId="si-component-responsible"
                      form="roles"
                      place="component"
                      subject={c.title}
                      metadata={metadata}
                      value={c.responsibleRoles}
                      onChange={(change) => onResponsible({ kind: 'component', id: c.uuid }, change)}
                    />
                  </Field>
                  {staleness === 'stale' && (
                    <button type="button" data-testid="si-refresh-component" onClick={() => void refreshComponent(idx)}>
                      {t('si_refresh_button')}
                    </button>
                  )}
                  {applyToScopes &&
                    onApplyComponentImport &&
                    (() => {
                      const source = resolveSource(c);
                      return source ? (
                        <ApplyToControl
                          scopes={applyToScopes}
                          onApply={(scope) => onApplyComponentImport(scope, source.componentDefinitionUuid, source.component)}
                        />
                      ) : null;
                    })()}
                  <button
                    type="button"
                    data-testid="si-remove-component"
                    aria-label={t('si_remove_component_aria', { title: c.title })}
                    onClick={() => removeComponent(c.uuid)}
                  >
                    <Icon name="delete" /> {t('si_remove_component_button')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
