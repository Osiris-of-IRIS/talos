/**
 * Editor for the control-implementations of a component or capability → implemented-requirements → set-parameters.
 * Source-driven pickers (T-142, extended to profiles by T-205): `source` picks a workspace
 * catalog *or* profile, `control-id` and `set-parameter.param-id` are entity-search typeaheads
 * (ADR-0013, `EntitySearchField` in `items` mode) seeded from the resolved source's own control set
 * — a profile's is its effective, recursively-resolved set (ADR-0032 §5/§7, T-206), same shape a
 * catalog's already was (manual entry still allowed; origin-agnostic so T-034 library catalogs
 * slot into the same lists). When the workspace has zero catalogs, shows an info message linking
 * to upload/library (T-161).
 *
 * Source resolution is back-matter-mediated (item 5, ADR-0024): picking a catalog or profile
 * creates/reuses a back-matter resource identifying it (`onEnsureSource`) instead of writing its
 * uuid directly into `source`. Control-id suggestions show the resolved control's headline, not a
 * raw id/uuid (item 7, ADR-0024). All pickers use `<EntitySearchField>` so focusing a pre-filled
 * field offers every option, not just the current value (item 3, ADR-0024).
 * A control that was withdrawn or is no longer in the source is greyed out and stays editable (ADR-0055 §3).
 * Decision IDs: ADR-0055, ADR-0003, ADR-0013, ADR-0016, ADR-0012, ADR-0024, ADR-0032 (feature IMPL-001, T-101/T-142/T-161/T-205).
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  sourceOptions,
  controlIdOptionsForSource,
  findSourceEntry,
  findSourceEntryByUuid,
  resolveControlForSource,
  sourceToRefUuid,
  type CatalogIndex,
} from '@/data/catalogResolution';
import { sourceAsReference } from '@/data/artifactReferences';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import type { ReferenceBinder } from '@/features/shared/references/binding';
import { useI18n } from '@/shared/i18n';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { EntitySearchField } from '@/shared/EntitySearchField';
import type { SearchItem } from '@/shared/useEntitySearch';
import { RequirementStateBadge } from '@/features/shared/RequirementStateBadge';
import { getParamName } from '@/models/readableId';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { viewerHref } from '@/config';
import { parseCommaList } from '@/data/commaList';
import type { Parameter } from '@/models/control';
import type { BackMatter } from '@/models/oscalBase';
import type {
  ControlImplementation,
  ImplementedRequirement,
  SetParameter,
} from '@/models/componentDefinition';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';

/** What has control-implementations: a component or a capability (ADR-0089). */
type ImplementsControls = { controlImplementations?: ControlImplementation[] };

interface Props<T extends ImplementsControls> {
  value: T;
  onChange: (next: T) => void;
  /** Workspace catalog index for source/control/param pickers (T-142); null while loading. */
  catalogIndex?: CatalogIndex | null;
  /** The owning artifact's back-matter, for source resolution (item 5, ADR-0024). */
  backMatter?: BackMatter;
  /** Ensures a back-matter resource exists for a picked catalog or profile and returns `#<resourceUuid>`. */
  onEnsureSource?: (uuid: string, title: string) => string;
  /** Compliance gate (ADR-0040, G6): resolves false when the picked catalog/profile may not be used. */
  admitSource?: (uuid: string) => Promise<boolean>;
  /** Marker text for a non-compliant source option ('' when usable). */
  sourceMarker?: (uuid: string) => string;
  /** Why the last picked source was refused (rendered above the control-implementations). */
  sourceNotice?: ReactNode;
  /** Resolve an unresolved source (ADR-0054 §2): applies `bind` to the owning artifact's
   * back-matter and returns the href the source must hold. Without it no Resolve… button. */
  onBindSource?: (bind: ReferenceBinder) => string;
}

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

function parseValues(raw: string): string[] | undefined {
  const vals = parseCommaList(raw);
  return vals.length > 0 ? vals : undefined;
}

/**
 * One set-parameter row. Keeps the values text in local state so mid-word spaces/commas survive
 * typing; the parsed array is written to the model on change. Exported (T-511) so the
 * Component-Definition Creation Assistant reuses the exact same choice/select-vs-free-text
 * behaviour instead of a second implementation.
 */
export function SetParameterRow({
  value,
  onChange,
  onRemove,
  paramOptions,
}: {
  value: SetParameter;
  onChange: (next: SetParameter) => void;
  onRemove: () => void;
  paramOptions: Parameter[];
}) {
  const { t } = useI18n();
  const [rawValues, setRawValues] = useState((value.values ?? []).join(', '));
  // Item 4 (UI feedback): once a choice-constrained param is picked, values must come from its
  // defined choices — no free text — so a selection can never drift out of sync with the control.
  const selectedParam = paramOptions.find((p) => p.id === value.paramId);
  const choices = selectedParam?.select?.choice;
  const paramSearchItems: SearchItem[] = paramOptions.map((p) => ({ id: p.id, title: getParamName(p) }));

  function toggleChoice(choice: string) {
    const set = new Set(value.values ?? []);
    if (set.has(choice)) set.delete(choice);
    else set.add(choice);
    onChange({ ...value, values: set.size > 0 ? [...set] : undefined });
  }

  return (
    <div data-testid="set-parameter">
      <EntitySearchField
        ariaLabel={t('ci_param_id_aria')}
        dataTestId="sp-param-id"
        placeholder={t('ci_param_id_placeholder')}
        value={value.paramId}
        items={paramSearchItems}
        onChange={(v) => onChange({ ...value, paramId: v })}
      />
      {choices ? (
        selectedParam!.select!.howMany === 'one-or-more' ? (
          <fieldset data-testid="sp-values-choice">
            <legend>{t('ci_param_choice_legend')}</legend>
            {choices.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={(value.values ?? []).includes(c)}
                  onChange={() => toggleChoice(c)}
                />
                {c}
              </label>
            ))}
          </fieldset>
        ) : (
          <select
            data-testid="sp-values-select"
            aria-label={t('ci_param_values_aria')}
            value={value.values?.[0] ?? ''}
            onChange={(e) => onChange({ ...value, values: e.target.value ? [e.target.value] : undefined })}
          >
            <option value="">{t('ci_param_choice_placeholder')}</option>
            {choices.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )
      ) : (
        <input
          aria-label={t('ci_param_values_aria')}
          data-testid="sp-values"
          value={rawValues}
          placeholder={t('ci_param_values_placeholder')}
          onChange={(e) => {
            setRawValues(e.target.value);
            onChange({ ...value, values: parseValues(e.target.value) });
          }}
        />
      )}
      <IconButton icon="close" label={t('ci_remove_set_parameter')} onClick={onRemove} />
    </div>
  );
}

export function ControlImplementationsEditor<T extends ImplementsControls>({
  value,
  onChange,
  catalogIndex,
  backMatter,
  onEnsureSource,
  admitSource,
  sourceMarker,
  sourceNotice,
  onBindSource,
}: Props<T>) {
  const { t } = useI18n();
  const cis = value.controlImplementations ?? [];
  // Only an id the document came with is called removed, not one being typed (as in the SSP editor).
  const [initialControlIds] = useState(
    () => new Map(cis.flatMap((ci) => ci.implementedRequirements).map((ir) => [ir.uuid, ir.controlId])),
  );
  const sourceSearchItems: SearchItem[] = catalogIndex
    ? sourceOptions(catalogIndex).map((o) => ({
        id: o.ref,
        title: o.title,
        badge: [t(o.kind === 'catalog' ? 'ci_source_kind_catalog' : 'ci_source_kind_profile'), sourceMarker?.(o.uuid)]
          .filter(Boolean)
          .join(' · '),
      }))
    : [];

  function update(mutator: (c: ImplementsControls) => void) {
    const next = structuredClone(value);
    mutator(next);
    onChange(next);
  }

  function addCi() {
    update((c) => {
      (c.controlImplementations ??= []).push({
        uuid: uuid(),
        source: '',
        description: '',
        implementedRequirements: [],
      } satisfies ControlImplementation);
    });
  }

  function addRequirement(ciIdx: number) {
    update((c) => {
      c.controlImplementations![ciIdx]!.implementedRequirements.push({
        uuid: uuid(),
        controlId: '',
        // OSCAL requires the description (ADR-0040); empty text is valid markup-multiline.
        description: '',
      } satisfies ImplementedRequirement);
    });
  }

  async function setSource(ciIdx: number, typed: string) {
    // If the typed/picked value directly names a workspace catalog's or profile's own uuid (T-205),
    // transparently "upgrade" it to a proper back-matter-mediated reference (item 5) instead of
    // storing the uuid directly; free text and already-resolved refs pass through unchanged.
    const refUuid = sourceToRefUuid(typed);
    const matched = catalogIndex && refUuid ? findSourceEntryByUuid(catalogIndex, refUuid) : undefined;
    if (matched && admitSource && !(await admitSource(matched.uuid))) return;
    const resolved = matched && onEnsureSource ? onEnsureSource(matched.uuid, matched.title) : typed;
    update((c) => (c.controlImplementations![ciIdx]!.source = resolved));
  }

  return (
    <div data-testid="control-implementations">
      <p>
        <strong>{t('ci_heading', { count: cis.length })}</strong>
      </p>
      {sourceNotice}
      {cis.map((ci, ciIdx) => {
        const resolvedSource = catalogIndex ? findSourceEntry(catalogIndex, ci.source, backMatter) : undefined;
        const stateOf = requirementStateResolver(catalogIndex ?? null, ci.source, backMatter);
        return (
        <fieldset key={ci.uuid} data-testid="control-implementation">
          <legend>{t('ci_legend')}</legend>
          <Field label={t('ci_source_label')} oscal="field_source" hint={t('ci_source_hint')}>
            <EntitySearchField
              dataTestId="ci-source"
              value={ci.source}
              placeholder={t('ci_source_placeholder')}
              items={sourceSearchItems}
              onChange={(v) => void setSource(ciIdx, v)}
            />
            {catalogIndex &&
              (resolvedSource ? (
                <small data-testid="ci-source-resolved">
                  {' '}
                  <Icon name={resolvedSource.kind === 'catalog' ? 'catalog' : 'profile'} /> ✓ {resolvedSource.title}
                </small>
              ) : (
                ci.source && <small> {t('ci_source_unresolved')}</small>
              ))}
          </Field>
          {catalogIndex && ci.source.trim() && !resolvedSource && onBindSource && (
            <ResolveReferenceButton
              testId="ci-source-resolve"
              href={sourceAsReference(ci.source)}
              backMatter={backMatter}
              targetTypes={['catalog', 'profile']}
              admit={async (r) => (!admitSource || (await admitSource(r.uuid)) ? true : t('resolve_ref_blocked'))}
              onBind={(bind) => {
                const href = onBindSource(bind);
                update((c) => (c.controlImplementations![ciIdx]!.source = href));
              }}
            />
          )}
          {catalogIndex && catalogIndex.catalogCount === 0 && (
            <p data-testid="no-catalogs-hint">
              {t('ci_no_catalogs_hint_pre')}{' '}
              <Link to="/catalogs">{t('landing_feature_catalogs')}</Link>
              {t('ci_no_catalogs_hint_mid')}{' '}
              <Link to="/library">{t('landing_feature_library')}</Link>.
            </p>
          )}
          <Field label={t('common_description')} composite wide>
            <MarkupEditor
              dataTestId="ci-description"
              ariaLabel={t('common_description')}
              rows={5}
              value={ci.description}
              onChange={(v) => update((c) => (c.controlImplementations![ciIdx]!.description = v))}
            />
          </Field>

          <div>
            <em>{t('ci_requirements_heading', { count: ci.implementedRequirements.length })}</em>
            {ci.implementedRequirements.map((ir, irIdx) => {
              const controlIdSearchItems: SearchItem[] = catalogIndex
                ? controlIdOptionsForSource(catalogIndex, ci.source, backMatter).map((o) => ({
                    id: o.value,
                    title: o.label,
                  }))
                : [];
              // Item 3 (UI feedback): show the actual control content next to the editable
              // fields, 40/60 like the read-only viewer (ADR-0028), so an author can see whether
              // the description/remarks actually fit the control they picked.
              const resolvedControl = catalogIndex
                ? resolveControlForSource(catalogIndex, ci.source, ir.controlId, backMatter)
                : undefined;
              const current = stateOf(ir.controlId);
              const typedUnknown = !current.control && initialControlIds.get(ir.uuid) !== ir.controlId;
              const state = typedUnknown ? 'unknown' : current.state;
              // A removed control with its last known content; its parameters stay editable too.
              const removedControl = state === 'removed' ? current.control : undefined;
              const shownControl = resolvedControl?.control ?? removedControl;
              const paramOptions = shownControl?.params ?? [];
              return (
              <fieldset
                key={ir.uuid}
                data-testid="implemented-requirement"
                data-requirement-state={state}
                className={isNotRequired(state) ? 'is-not-required' : undefined}
              >
                {(state === 'removed' || state === 'withdrawn') && (
                  <p data-testid="ir-not-required-hint">
                    {!shownControl && <RequirementStateBadge state={state} />} {t(`requirement_state_${state}_hint`)}{' '}
                    {t('requirement_state_still_editable')}
                  </p>
                )}
                <Field label={t('ci_control_id_label')}>
                  <EntitySearchField
                    dataTestId="ir-control-id"
                    value={ir.controlId}
                    placeholder={t('ci_control_id_placeholder')}
                    items={controlIdSearchItems}
                    onChange={(v) =>
                      update((c) => (c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!.controlId = v))
                    }
                  />
                </Field>

                <table className="control-requirements-table" data-testid="ir-requirements-table">
                  <colgroup>
                    <col className="control-requirements-col-control" />
                    <col className="control-requirements-col-detail" />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td>
                        {shownControl ? (
                          <ControlDisplay
                            control={shownControl}
                            setParameters={ir.setParameters}
                            viewerUrl={resolvedControl ? viewerHref(resolvedControl.catalogLibraryPath) : undefined}
                            removed={!!removedControl}
                          />
                        ) : (
                          <em data-testid="ir-control-unresolved-hint">{t('ci_control_unresolved_hint')}</em>
                        )}
                      </td>
                      <td>
                        <Field label={t('common_description')} composite wide>
                          <MarkupEditor
                            dataTestId="ir-description"
                            ariaLabel={t('common_description')}
                            rows={5}
                            value={ir.description ?? ''}
                            onChange={(v) =>
                              update(
                                (c) =>
                                  (c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!.description = v),
                              )
                            }
                          />
                        </Field>
                        <Field label={t('md_remarks_label')} composite wide>
                          <MarkupEditor
                            dataTestId="ir-remarks"
                            ariaLabel={t('md_remarks_label')}
                            rows={5}
                            value={ir.remarks ?? ''}
                            onChange={(v) =>
                              update(
                                (c) =>
                                  (c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!.remarks =
                                    v || undefined),
                              )
                            }
                          />
                        </Field>

                        <div data-testid="set-parameters">
                          <em>{t('ci_set_parameters_heading')}</em>
                          {(ir.setParameters ?? []).map((sp, spIdx) => (
                            <SetParameterRow
                              key={spIdx}
                              value={sp}
                              onChange={(next) =>
                                update(
                                  (c) =>
                                    (c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!.setParameters![spIdx] = next),
                                )
                              }
                              onRemove={() =>
                                update((c) =>
                                  c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!.setParameters!.splice(spIdx, 1),
                                )
                              }
                              paramOptions={paramOptions}
                            />
                          ))}
                          <button
                            type="button"
                            data-testid="add-set-parameter"
                            onClick={() =>
                              update((c) => {
                                const req = c.controlImplementations![ciIdx]!.implementedRequirements[irIdx]!;
                                (req.setParameters ??= []).push({ paramId: '' });
                              })
                            }
                          >
                            <Icon name="add" /> {t('ci_add_set_parameter')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>

                <button
                  type="button"
                  aria-label={t('ci_remove_requirement_aria')}
                  onClick={() =>
                    update((c) => c.controlImplementations![ciIdx]!.implementedRequirements.splice(irIdx, 1))
                  }
                >
                  <Icon name="delete" /> {t('ci_remove_requirement_button')}
                </button>
              </fieldset>
              );
            })}
            <button type="button" data-testid="add-requirement" onClick={() => addRequirement(ciIdx)}>
              <Icon name="add" /> {t('ci_add_requirement')}
            </button>
          </div>

          <button
            type="button"
            aria-label={t('ci_remove_ci_aria')}
            onClick={() => update((c) => c.controlImplementations!.splice(ciIdx, 1))}
          >
            <Icon name="delete" /> {t('ci_remove_ci_button')}
          </button>
        </fieldset>
        );
      })}
      <button type="button" data-testid="add-control-implementation" onClick={addCi}>
        <Icon name="add" /> {t('ci_add_ci')}
      </button>
    </div>
  );
}
