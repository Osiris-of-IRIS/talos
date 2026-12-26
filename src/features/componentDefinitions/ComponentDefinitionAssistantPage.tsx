/**
 * Component-Definition Creation Assistant (T-511, ADR-0036, MVP Feedback "component-definition
 * assistant"): guided single-component component-definition creation — component fields, a
 * single catalog/profile source, and a description-per-control screen. Reuses the same building
 * blocks the plain editor already has (`SetParameterRow` from `ControlImplementationsEditor`,
 * `ControlDisplay`, the `.control-requirements-table` 40/60 layout) — the assistant's own
 * contribution is the guided flow and the "generate one requirement per control" step, not a
 * second implementation of anything the editor already has (same precedent as
 * `ProfileCreationAssistantPage`).
 *
 * Of the metadata only the remarks are asked for (ADR-0036 §2): the title comes from a template, the
 * creator from the settings (ADR-0033). It creates complete documents only: component title, type,
 * description, remarks and source are required (ADR-0086).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { useGatedSelection } from '@/features/shared/compliance/useInputGate';
import {
  sourceOptions,
  catalogLibraryPathOf,
  findSourceEntryByUuid,
  uniqueCatalogControlEntries,
} from '@/data/catalogResolution';
import { loadUserSettings } from '@/data/userSettingsStore';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import { ensureArtifactResource } from '@/models/backMatter';
import { componentTypeOptions } from '@/models/componentTypes';
import { DatalistInput } from '@/shared/DatalistInput';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { getControlLabel } from '@/models/controlDisplay';
import { SetParameterRow } from './ControlImplementationsEditor';
import { createBlankComponentDefinition } from './blank';
import { viewerHref } from '@/config';
import { OscalNote } from '@/shared/OscalNote';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useUserSettingsState } from '@/shared/useUserSettings';
import { hasDefaultCreator } from '@/models/userSettings';
import { activeControlEntries } from '@/models/controlDiff';
import type { ComponentDefinition, DefinedComponent, ImplementedRequirement } from '@/models/componentDefinition';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';


const repo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

export function ComponentDefinitionAssistantPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { settings, loaded } = useUserSettingsState();
  const catalogIndex = useCatalogIndex();
  const paramsExpanded = useExpandedSet();

  const [componentTitle, setComponentTitle] = useState('');
  const [componentType, setComponentType] = useState('software');
  const [componentDescription, setComponentDescription] = useState('');
  const [remarks, setRemarks] = useState('');
  const [sourceUuid, setSourceUuid] = useState('');
  const [requirements, setRequirements] = useState<ImplementedRequirement[]>([]);
  /** Withdrawn controls of the source, left out of the requirements (ADR-0055). */
  const [withdrawnCount, setWithdrawnCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges({ componentTitle, componentType, componentDescription, remarks, sourceUuid, requirements });
  // Compliance gate (ADR-0040, G7): only an OSCAL-compliant catalog/profile can be the source.
  const workspaceCatalogs = useWorkspaceCatalogs();
  const workspaceProfiles = useWorkspaceProfiles();
  const sourceGate = useGatedSelection([...workspaceCatalogs, ...workspaceProfiles], sourceUuid, 'cdef-assistant-source');
  const sourceUsable = sourceGate.usable;

  const sourceEntry = sourceUuid && catalogIndex ? findSourceEntryByUuid(catalogIndex, sourceUuid) : undefined;

  const sourceSearchItems: SearchItem[] = catalogIndex
    ? sourceOptions(catalogIndex).map((o) => ({
        id: o.uuid,
        title: o.title,
        badge: [t(o.kind === 'catalog' ? 'ci_source_kind_catalog' : 'ci_source_kind_profile'), sourceGate.markerFor(o.uuid)]
          .filter(Boolean)
          .join(' · '),
      }))
    : [];

  // The requirement set is entirely derived from the picked source (item 2) — a stale set from a
  // previously-picked source could reference control-ids that don't exist in the new one, same
  // reset rationale as ProfileCreationAssistantPage's includeIds reset on sourcePick change.
  // Depends on `sourceUuid`/`catalogIndex` only, not the `sourceEntry` object itself:
  // `findSourceEntryByUuid` (via `combinedSourceEntries`) allocates a fresh wrapper object on
  // every call, so using it as a dependency would re-fire this effect on every render.
  useEffect(() => {
    if (!sourceUuid || !catalogIndex || !sourceUsable) {
      setRequirements([]);
      return;
    }
    const entry = findSourceEntryByUuid(catalogIndex, sourceUuid);
    if (!entry) {
      setRequirements([]);
      return;
    }
    const all = uniqueCatalogControlEntries(entry.controlsById);
    const unique = activeControlEntries(all);
    setWithdrawnCount(all.length - unique.length);
    // Every generated requirement carries the OSCAL-required description from the start (ADR-0040):
    // empty text is valid markup-multiline, so a row the user leaves blank still exports compliant.
    setRequirements(unique.map(([id]): ImplementedRequirement => ({ uuid: uuid(), controlId: id, description: '' })));
  }, [sourceUuid, catalogIndex, sourceUsable]);

  function patchRequirement(idx: number, mutator: (r: ImplementedRequirement) => void) {
    setRequirements((prev) => {
      const next = [...prev];
      const clone = structuredClone(next[idx]!);
      mutator(clone);
      next[idx] = clone;
      return next;
    });
  }

  // Required here, not in the editor, where a draft may stay incomplete (ADR-0086).
  const missing = [
    !componentTitle.trim() && t('cdef_field_component_title'),
    !componentType.trim() && t('cdef_component_type_label'),
    !componentDescription.trim() && t('common_description'),
    !remarks.trim() && t('md_remarks_label'),
    !sourceEntry && t('cdefa_source_label'),
  ].filter((name): name is string => Boolean(name));
  const canCreate = missing.length === 0 && sourceUsable;

  async function onCreate() {
    if (!canCreate || !sourceEntry) return;
    setSaving(true);
    try {
      let cd = createBlankComponentDefinition();
      cd.metadata.title = t('cdefa_generated_title', { title: componentTitle });
      cd.metadata.remarks = remarks;
      cd = applyDocumentDefaults(cd, await loadUserSettings());

      const resourceUuid = ensureArtifactResource(cd, sourceEntry.uuid, sourceEntry.title);
      const component: DefinedComponent = {
        uuid: uuid(),
        type: componentType,
        title: componentTitle,
        description: componentDescription,
        controlImplementations: [
          {
            uuid: uuid(),
            source: `#${resourceUuid}`,
            description: t('cdefa_ci_description_template', { title: componentTitle, source: sourceEntry.title }),
            implementedRequirements: requirements,
          },
        ],
      };
      cd.components = [component];

      await repo().create({ uuid: cd.uuid, type: 'componentDefinition', origin: 'user', artifact: cd });
      saved();
      navigate(`/component-definitions/${cd.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main data-testid="cdef-assistant">
      <p>
        <Link to="/component-definitions">← {t('landing_feature_component_definitions')}</Link>
      </p>
      <h1><Icon name="componentDefinitionAssistant" /> {t('cdefa_heading')}</h1>
      <p>
        <small>{t('cdefa_intro')}</small>
      </p>
      <OscalNote about="assistant_component_definition" />
      {/* Above the form: whoever follows the link leaves the page and what was typed. */}
      {loaded && !hasDefaultCreator(settings.creator) && (
        <p data-testid="cdefa-no-creator">
          <Icon name="tip" /> {t('cdefa_no_creator')} <Link to="/settings">{t('common_settings')}</Link>
        </p>
      )}

      <fieldset>
        <legend>{t('cdefa_step_component')}</legend>
        <div className="fields">
        <Field label={t('cdef_field_component_title')}>
          <input
            aria-label={t('cdef_field_component_title')}
            data-testid="cdefa-component-title"
            value={componentTitle}
            onChange={(e) => setComponentTitle(e.target.value)}
          />
        </Field>
        <Field label={t('cdef_component_type_label')} hint={t('cdef_component_type_hint')}>
          <DatalistInput
            ariaLabel={t('cdef_component_type_aria')}
            dataTestId="cdefa-component-type"
            listId="cdefa-component-type-options"
            options={componentTypeOptions(t)}
            value={componentType}
            onChange={setComponentType}
          />
        </Field>
        </div>
        <Field label={t('common_description')} composite wide>
          <MarkupEditor
            dataTestId="cdefa-component-description"
            ariaLabel={t('cdef_field_component_description')}
            rows={5}
            value={componentDescription}
            onChange={setComponentDescription}
          />
        </Field>
        <Field label={t('md_remarks_label')} hint={t('cdefa_remarks_hint')} composite wide>
          <MarkupEditor dataTestId="cdefa-remarks" ariaLabel={t('md_remarks_label')} rows={3} value={remarks} onChange={setRemarks} />
        </Field>
      </fieldset>

      <fieldset>
        <legend>{t('cdefa_step_source')}</legend>
        <Field label={t('cdefa_source_label')} hint={t('cdefa_source_hint')}>
          <EntitySearchField
            ariaLabel={t('cdefa_source_label')}
            dataTestId="cdefa-source-picker"
            items={sourceSearchItems}
            value={sourceUuid}
            onChange={setSourceUuid}
          />
        </Field>
        {sourceGate.pending && <small> {t('gate_checking')}</small>}
        {sourceGate.notice}
        {catalogIndex && catalogIndex.catalogCount === 0 && (
          <p data-testid="cdefa-no-catalogs-hint">
            {t('ci_no_catalogs_hint_pre')}{' '}
            <Link to="/catalogs">{t('landing_feature_catalogs')}</Link>
            {t('ci_no_catalogs_hint_mid')}{' '}
            <Link to="/library">{t('landing_feature_library')}</Link>.
          </p>
        )}
      </fieldset>

      {sourceEntry && sourceUsable && (
        <fieldset>
          <legend>{t('cdefa_requirements_heading', { count: requirements.length })}</legend>
          {withdrawnCount > 0 && (
            <p data-testid="cdefa-withdrawn-skipped">
              <small>{t('withdrawn_not_offered', { count: withdrawnCount })}</small>
            </p>
          )}
          <table className="control-requirements-table" data-testid="cdefa-requirements-table">
            <colgroup>
              <col className="control-requirements-col-control" />
              <col className="control-requirements-col-detail" />
            </colgroup>
            <tbody>
              {requirements.map((req, idx) => {
                const control = sourceEntry.controlsById.get(req.controlId);
                const hasParams = !!control?.params?.length;
                const showParams = paramsExpanded.isExpanded(req.uuid);
                return (
                  <tr
                    key={req.uuid}
                    data-testid="cdefa-requirement-row"
                    className={hasParams ? 'has-param-warning' : undefined}
                  >
                    <td>
                      {control && (
                        <ControlDisplay
                          control={control}
                          setParameters={req.setParameters}
                          viewerUrl={catalogIndex ? viewerHref(catalogLibraryPathOf(catalogIndex, sourceEntry, req.controlId)) : undefined}
                        />
                      )}
                      {hasParams && (
                        <div>
                          <button
                            type="button"
                            data-testid="cdefa-set-parameter-toggle"
                            aria-label={t('cdefa_set_parameter_toggle_aria', { controlId: control ? getControlLabel(control) : req.controlId })}
                            aria-expanded={showParams}
                            onClick={() => paramsExpanded.toggle(req.uuid)}
                          >
                            λ {t('cdefa_set_parameter_button')}
                          </button>
                          {showParams && (
                            <div data-testid="cdefa-set-parameters">
                              {(req.setParameters ?? []).map((sp, spIdx) => (
                                <SetParameterRow
                                  key={spIdx}
                                  value={sp}
                                  paramOptions={control!.params!}
                                  onChange={(next) =>
                                    patchRequirement(idx, (r) => {
                                      r.setParameters![spIdx] = next;
                                    })
                                  }
                                  onRemove={() =>
                                    patchRequirement(idx, (r) => {
                                      r.setParameters!.splice(spIdx, 1);
                                    })
                                  }
                                />
                              ))}
                              <button
                                type="button"
                                data-testid="cdefa-add-set-parameter"
                                onClick={() =>
                                  patchRequirement(idx, (r) => {
                                    (r.setParameters ??= []).push({ paramId: '' });
                                  })
                                }
                              >
                                <Icon name="add" /> {t('ci_add_set_parameter')}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      <Field label={t('common_description')} optional composite wide>
                        <MarkupEditor
                          dataTestId="cdefa-requirement-description"
                          ariaLabel={t('common_description')}
                          rows={4}
                          value={req.description ?? ''}
                          onChange={(v) =>
                            patchRequirement(idx, (r) => {
                              r.description = v;
                            })
                          }
                        />
                      </Field>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </fieldset>
      )}

      {missing.length > 0 && (
        <p id="cdefa-missing" data-testid="cdefa-missing" role="status">
          <Icon name="tip" /> {t('form_still_missing', { fields: missing.join(', ') })}
        </p>
      )}
      <button type="button" aria-describedby={missing.length > 0 ? 'cdefa-missing' : undefined} disabled={!canCreate || saving} onClick={() => void onCreate()} data-testid="cdefa-create">
        <Icon name="confirm" /> {t('cdefa_create_button')}
      </button>
    </main>
  );
}
