/**
 * SSP control-implementation editor: implemented-requirements, each with by-components that
 * reference the SSP's own (imported) system-implementation components — never free text or an
 * external component-definition uuid directly, so every by-component resolves. Deferred:
 * statements, set-parameters (not requested for this pass — see MVP feedback). Control-id options
 * are offered from all workspace catalogs (unscoped): unlike component-definitions, an SSP has no
 * per-requirement "source" — its controls come from `import-profile`, and profiles are deferred
 * (ADR-0017), so a single unscoped picker is used instead of a source-scoped one (T-142).
 * A control that was withdrawn or is no longer a requirement is greyed out; everything about it stays
 * editable (ADR-0055 §3).
 * Decision IDs: ADR-0003, ADR-0016, ADR-0017, ADR-0023, ADR-0055, ADR-0078.
 */
import { useMemo, useState } from 'react';
import { ByComponentParams } from './ByComponentParams';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import type { BackMatter, Metadata } from '@/models/oscalBase';
import { suggestsImplemented, type OnResponsible } from '@/data/responsiblePlaces';
import { ResponsibleField } from '@/features/shared/responsible/ResponsibleField';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { StatusLabel } from '@/shared/StatusLabel';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { findMatchingRequirementDescription } from './componentImport';
import {
  controlStatus,
  getImplementationStatus,
  getImplementationStatusRemarks,
  lacksReason,
  setImplementationStatus,
  setImplementationStatusRemarks,
  IMPLEMENTATION_STATUS_VALUES,
} from '@/models/implementationStatus';
import { RequirementStateBadge } from '@/features/shared/RequirementStateBadge';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { allControlIdOptions, type CatalogIndex } from '@/data/catalogResolution';
import { ControlRef } from '@/features/shared/ControlRef';
import { getControlLabel } from '@/models/controlDisplay';
import { ApplyToControl } from './ApplyToControl';
import type { PropagationPreview, PropagationScope, PropagationResult } from './propagateChange';
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type {
  ByComponent,
  ImplementationStatusField,
  SspControlImplementation,
  SspImplementedRequirement,
  SystemComponent,
} from '@/models/ssp';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

export type ApplyArguments = [
  scope: PropagationScope,
  component: SystemComponent,
  controlId: string,
  status: ImplementationStatusField | undefined,
  description: string,
  controlLabel: string,
];

interface Props {
  value: SspControlImplementation;
  onChange: (next: SspControlImplementation) => void;
  systemComponents: SystemComponent[];
  catalogIndex: CatalogIndex | null;
  /** The SSP's import-profile href and back-matter: controls resolve through that profile first, so
   * its tailoring shows (ADR-0050 §5). */
  importProfileHref?: string;
  backMatter?: BackMatter;
  /** For who is responsible (ADR-0099). */
  metadata: Metadata;
  onResponsible: OnResponsible;
  /** For prefilling a by-component's description from its source component (item 3, ADR-0028). */
  workspaceComponentDefs: StoredArtifact<ComponentDefinition>[];
  /** "Apply to..." (T-512, ADR-0037): this SSP's own propagation scopes, and the callback that
   * actually writes a by-component's status+description into every matching target SSP. `null`
   * (not just an empty array) while the SSP is still unsaved — a brand-new document has no other
   * SSPs to have already been matched to it, so the control is hidden entirely rather than shown
   * disabled. */
  applyToScopes: PropagationScope[] | null;
  onApplyByComponentField?: (...args: ApplyArguments) => Promise<PropagationResult>;
  /** What that would overwrite (ADR-0037 §5a). */
  onPreviewByComponentField?: (...args: ApplyArguments) => Promise<PropagationPreview>;
}

export function SspControlImplementationEditor({
  value,
  onChange,
  systemComponents,
  catalogIndex,
  importProfileHref,
  backMatter,
  metadata,
  onResponsible,
  workspaceComponentDefs,
  applyToScopes,
  onApplyByComponentField,
  onPreviewByComponentField,
}: Props) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  const stateOf = useMemo(
    () => requirementStateResolver(catalogIndex, importProfileHref, backMatter),
    [catalogIndex, importProfileHref, backMatter],
  );
  // An id that nothing contains is "no longer a requirement" only if the SSP came with it — not
  // while the user is typing one.
  const [initialControlIds] = useState(() => new Map(value.implementedRequirements.map((ir) => [ir.uuid, ir.controlId])));

  function patch(mutator: (draft: SspControlImplementation) => void) {
    const draft = structuredClone(value);
    mutator(draft);
    onChange(draft);
  }

  function addRequirement() {
    const ir: SspImplementedRequirement = { uuid: uuid(), controlId: '', byComponents: [] };
    patch((d) => d.implementedRequirements.push(ir));
    expanded.expand(ir.uuid);
  }

  function removeRequirement(idx: number) {
    const removedUuid = value.implementedRequirements[idx]!.uuid;
    patch((d) => d.implementedRequirements.splice(idx, 1));
    expanded.collapse(removedUuid);
  }

  function patchRequirement(idx: number, mutator: (ir: SspImplementedRequirement) => void) {
    patch((d) => mutator(d.implementedRequirements[idx]!));
  }

  function addByComponent(irIdx: number) {
    const bc: ByComponent = { componentUuid: '', uuid: uuid(), description: '' };
    patch((d) => (d.implementedRequirements[irIdx]!.byComponents ??= []).push(bc));
  }

  function removeByComponent(irIdx: number, bcIdx: number) {
    patch((d) => d.implementedRequirements[irIdx]!.byComponents!.splice(bcIdx, 1));
  }

  function updateByComponent(irIdx: number, bcIdx: number, patchFn: (bc: ByComponent) => ByComponent) {
    patch((d) => {
      const bcs = d.implementedRequirements[irIdx]!.byComponents!;
      bcs[bcIdx] = patchFn(bcs[bcIdx]!);
    });
  }

  const controlIdSearchItems: SearchItem[] = catalogIndex
    ? allControlIdOptions(catalogIndex).map((o) => ({ id: o.value, title: o.label }))
    : [];

  return (
    <div data-testid="ssp-control-implementation-editor">
      <Field label={t('common_description')} composite wide>
        <MarkupEditor
          dataTestId="ci-description"
          ariaLabel={t('common_description')}
          rows={5}
          value={value.description}
          onChange={(v) => patch((d) => (d.description = v))}
        />
      </Field>

      <div data-testid="ci-requirements-list">
        {value.implementedRequirements.map((ir, irIdx) => {
          const isOpen = expanded.isExpanded(ir.uuid);
          const resolved = stateOf(ir.controlId);
          const irControl = resolved.control;
          const typedUnknown = !irControl && initialControlIds.get(ir.uuid) !== ir.controlId;
          const state = typedUnknown ? 'unknown' : resolved.state;
          return (
            <div
              key={ir.uuid}
              className={isNotRequired(state) ? 'collapsible-section is-not-required' : 'collapsible-section'}
              data-testid="ir-row"
              data-requirement-state={state}
            >
              <button
                type="button"
                className="collapsible-toggle"
                data-testid="ir-summary"
                aria-expanded={isOpen}
                onClick={() => expanded.toggle(ir.uuid)}
              >
                {isOpen ? '▾' : '▸'}{' '}
                {ir.controlId ? (
                  <ControlRef
                    reference={ir.controlId}
                    control={irControl}
                    lookedUp={!!catalogIndex}
                  />
                ) : (
                  t('ci_untitled_requirement')
                )}{' '}
                <small>· {t('ssp_by_components_count', { count: (ir.byComponents ?? []).length })}</small>{' '}
                {state === 'removed' || state === 'withdrawn' ? <RequirementStateBadge state={state} /> : <StatusLabel status={controlStatus(ir, irControl)} />}
              </button>
              {isOpen && (
                <div className="collapsible-body" data-testid="ir-body">
                  {(state === 'removed' || state === 'withdrawn') && (
                    <p data-testid="ir-not-required-hint">
                      {t(`requirement_state_${state}_hint`)} {t('requirement_state_still_editable')}
                    </p>
                  )}
                  {irControl && (
                    <ControlDisplay control={irControl} setParameters={ir.setParameters} removed={state === 'removed'} full />
                  )}
                  {(ir.statements ?? []).some((s) => s.byComponents?.length) && (
                    <p role="note" data-testid="ir-statements-note">
                      <small>{t('ssp_statements_note', { count: ir.statements!.length })}</small>
                    </p>
                  )}
                  <Field label={t('ci_control_id_label')}>
                    <EntitySearchField
                      dataTestId="ir-control-id"
                      value={ir.controlId}
                      items={controlIdSearchItems}
                      onChange={(v) => patchRequirement(irIdx, (d) => (d.controlId = v))}
                    />
                  </Field>
                  <Field label={t('resp_heading')} composite wide>
                    <ResponsibleField
                      testId="ir-responsible"
                      form="roles"
                      place="requirement"
                      subject={irControl ? getControlLabel(irControl) : ir.controlId}
                      metadata={metadata}
                      value={ir.responsibleRoles}
                      onChange={(change) => onResponsible({ kind: 'requirement', id: ir.uuid }, change)}
                    />
                  </Field>
                  {irControl && suggestsImplemented(ir, irControl) && (
                    <p role="note" data-testid="ir-suggest-implemented">
                      <Icon name="tip" /> {t('resp_suggest_implemented')}
                    </p>
                  )}
                  <Field label={t('md_remarks_label')} composite wide>
                    <MarkupEditor
                      dataTestId="ir-remarks"
                      ariaLabel={t('md_remarks_label')}
                      rows={5}
                      value={ir.remarks ?? ''}
                      onChange={(v) => patchRequirement(irIdx, (d) => (d.remarks = v || undefined))}
                    />
                  </Field>

                  <div data-testid="ir-by-components">
                    <p>
                      <strong>{t('ci_by_components_heading')}</strong>
                    </p>
                    {(ir.byComponents ?? []).map((bc, bcIdx) => (
                      <div key={bc.uuid} className="collapsible-section form-box" data-testid="bc-row">
                        <Field label={t('bc_component_label')} oscal="field_by_component">
                        <select
                          data-testid="bc-component-select"
                          aria-label={t('bc_component_label')}
                          value={bc.componentUuid}
                          onChange={(e) =>
                            updateByComponent(irIdx, bcIdx, (b) => {
                              const componentUuid = e.target.value;
                              // Prefill from the source component's own matching requirement
                              // (item 3, ADR-0028) — only when the description is still empty, so
                              // a description the user already typed is never silently overwritten.
                              if (b.description) return { ...b, componentUuid };
                              const selected = systemComponents.find((c) => c.uuid === componentUuid);
                              const prefill = selected
                                ? findMatchingRequirementDescription(selected, ir.controlId, workspaceComponentDefs, backMatter)
                                : undefined;
                              return prefill ? { ...b, componentUuid, description: prefill } : { ...b, componentUuid };
                            })
                          }
                        >
                          <option value="">{t('bc_component_placeholder')}</option>
                          {systemComponents.map((c) => (
                            <option key={c.uuid} value={c.uuid}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                        </Field>
                        <Field label={t('common_description')} composite wide>
                        <MarkupEditor
                          dataTestId="bc-description"
                          ariaLabel={t('common_description')}
                          rows={5}
                          value={bc.description}
                          onChange={(v) => updateByComponent(irIdx, bcIdx, (b) => ({ ...b, description: v }))}
                        />
                        </Field>
                        <Field label={t('bc_status_label')} oscal="field_implementation_status">
                        <select
                          data-testid="bc-status"
                          aria-label={t('bc_status_label')}
                          value={getImplementationStatus(bc) ?? ''}
                          onChange={(e) =>
                            updateByComponent(irIdx, bcIdx, (b) =>
                              setImplementationStatus(
                                b,
                                (e.target.value || undefined) as (typeof IMPLEMENTATION_STATUS_VALUES)[number] | undefined,
                              ),
                            )
                          }
                        >
                          <option value="">{t('bc_status_placeholder')}</option>
                          {IMPLEMENTATION_STATUS_VALUES.map((s) => (
                            <option key={s} value={s}>
                              {t(`implementation_status_${s}`)}
                            </option>
                          ))}
                        </select>
                        </Field>
                        {lacksReason(bc) && (
                          <p role="note" data-testid="bc-no-reason">
                            <small>
                              <Icon name="warning" /> {t('bc_not_applicable_reason')}
                            </small>
                          </p>
                        )}
                        <Field label={t('bc_status_remarks_label')} composite wide>
                        <MarkupEditor
                          dataTestId="bc-status-remarks"
                          ariaLabel={t('bc_status_remarks_label')}
                          placeholder={getImplementationStatus(bc) ? undefined : t('bc_status_remarks_needs_state')}
                          rows={2}
                          disabled={!getImplementationStatus(bc)}
                          value={getImplementationStatusRemarks(bc) ?? ''}
                          onChange={(v) => updateByComponent(irIdx, bcIdx, (b) => setImplementationStatusRemarks(b, v))}
                        />
                        </Field>
                        {irControl && (
                          <ByComponentParams
                            control={irControl}
                            requirementSetParameters={ir.setParameters}
                            value={bc.setParameters}
                            onChange={(next) =>
                              updateByComponent(irIdx, bcIdx, (b) => {
                                const updated: ByComponent = { ...b, setParameters: next };
                                if (!next) delete updated.setParameters;
                                return updated;
                              })
                            }
                          />
                        )}
                        {applyToScopes && onApplyByComponentField && (() => {
                          const component = systemComponents.find((c) => c.uuid === bc.componentUuid);
                          const label = irControl ? getControlLabel(irControl) : ir.controlId;
                          const args = (scope: PropagationScope, c: SystemComponent): ApplyArguments => [scope, c, ir.controlId, bc.implementationStatus, bc.description, label];
                          return component ? (
                            <ApplyToControl
                              scopes={applyToScopes}
                              controlLabel={label}
                              onPreview={onPreviewByComponentField && ((scope) => onPreviewByComponentField(...args(scope, component)))}
                              onApply={(scope) => onApplyByComponentField(...args(scope, component))}
                            />
                          ) : null;
                        })()}
                        <IconButton icon="delete" label={t('ci_remove_by_component_aria')} onClick={() => removeByComponent(irIdx, bcIdx)} />
                      </div>
                    ))}
                    <button type="button" data-testid="ci-add-by-component" onClick={() => addByComponent(irIdx)}>
                      <Icon name="add" /> {t('ci_add_by_component')}
                    </button>
                  </div>

                  <button type="button" data-testid="ir-remove" onClick={() => removeRequirement(irIdx)}>
                    <Icon name="delete" /> {t('ci_remove_requirement_button')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" data-testid="ci-add-requirement" onClick={addRequirement}>
        <Icon name="add" /> {t('ci_add_requirement')}
      </button>
    </div>
  );
}
