// Profile "Modify" tab (ADR-0047 §6, PO Q4): the resolved control set with each control's params
// (values set by the profile) and alters; editable in the editor. Set-parameters and alters outside
// the resolved set are listed and kept. Each control is shown as tailored (ADR-0050 §5): added parts
// marked, removed items listed, unmatched alters warned about and logged.
// Rows are collapsed: a resolved Grundschutz++ profile has ≈ 1,000 controls. Decision IDs:
// ADR-0047, ADR-0050, ADR-0068, ADR-0032, ADR-0016, ADR-0038.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { CommaListInput } from '@/shared/CommaListInput';
import { MarkupView } from '@/shared/MarkupView';
import { logger } from '@/shared/logger';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ParamRef } from '@/features/shared/ParamRef';
import { getParamName } from '@/models/readableId';
import { ControlRef } from '@/features/shared/ControlRef';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { resolveControl, uniqueCatalogControlEntries, normalizeControlIdKey } from '@/data/catalogResolution';
import { controlMatchesSearch, getControlHeadline, describeControlRef } from '@/models/controlDisplay';
import { contextForControl, renderProseHtml } from '@/models/paramResolution';
import { useParamLabels } from '@/features/shared/useParamLabels';
import type { ControlTailoring, ModifyDiagnostic } from '@/models/profileModify';
import type { ProfileEffectiveResolution } from '@/data/profileImportResolution';
import {
  addAlterPart,
  addAlterRemove,
  getSetParameterValues,
  removeAlter,
  removeAlterAdd,
  removeAlterRemove,
  setParameterValues,
  unresolvedTailoring,
} from '@/models/profileTailoring';
import type { Alter, AlterPosition, AlterRemove, Profile } from '@/models/profile';
import type { Control, Parameter, Part } from '@/models/control';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { ProfileAssessment } from './ProfileAssessment';

type Update = (fn: (p: Profile) => Profile) => void;

const REMOVE_KINDS = [
  ['by-id', 'byId'],
  ['by-name', 'byName'],
  ['by-class', 'byClass'],
] as const;
const POSITIONS: AlterPosition[] = ['starting', 'ending', 'before', 'after'];

function describeRemove(r: AlterRemove): string {
  if (r.byId) return `by-id: ${r.byId}`;
  if (r.byName) return `by-name: ${r.byName}`;
  if (r.byClass) return `by-class: ${r.byClass}`;
  if (r.byItemName) return `by-item-name: ${r.byItemName}`;
  if (r.byNs) return `by-ns: ${r.byNs}`;
  return '—';
}

function ParamRow({
  param,
  profile,
  update,
}: {
  param: Parameter;
  profile: Profile;
  update?: Update;
}) {
  const { t } = useI18n();
  const values = getSetParameterValues(profile, param.id);
  const choices = param.select?.choice ?? [];
  const label = (
    <>
      λ <ParamRef id={param.id} param={param} />
    </>
  );
  if (!update) {
    return (
      <li data-testid="modify-param" data-param-id={param.id}>
        {label} = {values.length ? values.join(', ') : '—'}
      </li>
    );
  }
  const set = (next: string[]) => update((p) => setParameterValues(p, param.id, next));
  return (
    <li data-testid="modify-param" data-param-id={param.id}>
      {label} ={' '}
      {choices.length > 0 && param.select?.howMany !== 'one-or-more' ? (
        <select
          aria-label={t('modify_param_value_aria', { id: getParamName(param) })}
          data-testid="modify-param-choice"
          value={values[0] ?? ''}
          onChange={(e) => set(e.target.value ? [e.target.value] : [])}
        >
          <option value="">{t('modify_param_unset')}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <CommaListInput
          value={values}
          onChange={set}
          ariaLabel={t('modify_param_value_aria', { id: getParamName(param) })}
          placeholder={choices.length ? choices.join(', ') : t('ci_param_values_placeholder')}
          testId="modify-param-value"
        />
      )}
    </li>
  );
}

function AlterList({ alters, update }: { alters: Alter[]; update?: Update }) {
  const { t } = useI18n();
  return (
    <ul>
      {alters.flatMap((a) => [
        ...(a.removes ?? []).map((r, i) => (
          <li key={`${a.controlId}-r-${i}`} data-testid="alter-remove-item">
            <Icon name="close" /> {t('alter_remove_label')} {describeRemove(r)}{' '}
            {update && (
              <button
                type="button"
                data-testid="alter-remove-delete"
                onClick={() => update((p) => removeAlterRemove(p, a.controlId, i))}
              >
                <Icon name="delete" /> {t('common_remove')}
              </button>
            )}
          </li>
        )),
        ...(a.adds ?? []).map((ad, i) => (
          <li key={`${a.controlId}-a-${i}`} data-testid="alter-add-item">
            <Icon name="add" /> {t('alter_add_label')} {ad.position ?? 'ending'}
            {ad.byId && <> {ad.byId}</>}:{' '}
            {(ad.parts ?? []).map((pt, k) => (
              <span key={k}>
                <code>{pt.name}</code> {pt.title && <MarkupView value={pt.title} />}{' '}
                {pt.prose && <MarkupView value={pt.prose} />}
              </span>
            ))}
            {Boolean(ad.params?.length || ad.props?.length || ad.links?.length || ad.title) && (
              <small> {t('alter_add_more')}</small>
            )}{' '}
            {update && (
              <button
                type="button"
                data-testid="alter-add-delete"
                onClick={() => update((p) => removeAlterAdd(p, a.controlId, i))}
              >
                <Icon name="delete" /> {t('common_remove')}
              </button>
            )}
          </li>
        )),
      ])}
    </ul>
  );
}

function AlterForms({ controlId, update }: { controlId: string; update: Update }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<(typeof REMOVE_KINDS)[number][0]>('by-name');
  const [removeValue, setRemoveValue] = useState('');
  const [position, setPosition] = useState<AlterPosition>('ending');
  const [byId, setById] = useState('');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [prose, setProse] = useState('');
  const needsById = position === 'before' || position === 'after';

  return (
    <div className="alter-forms">
      <p>
        <select
          aria-label={t('alter_remove_kind_aria')}
          data-testid="alter-remove-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          {REMOVE_KINDS.map(([k]) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>{' '}
        <input
          aria-label={t('alter_remove_value_aria')}
          data-testid="alter-remove-value"
          value={removeValue}
          onChange={(e) => setRemoveValue(e.target.value)}
        />{' '}
        <button
          type="button"
          data-testid="alter-remove-add"
          disabled={!removeValue.trim()}
          onClick={() => {
            const key = REMOVE_KINDS.find(([k]) => k === kind)![1];
            update((p) => addAlterRemove(p, controlId, { [key]: removeValue }));
            setRemoveValue('');
          }}
        >
          <Icon name="close" /> {t('alter_remove_add')}
        </button>
      </p>
      <p>
        <select
          aria-label={t('alter_add_position_aria')}
          data-testid="alter-add-position"
          value={position}
          onChange={(e) => setPosition(e.target.value as AlterPosition)}
        >
          {POSITIONS.map((pos) => (
            <option key={pos} value={pos}>
              {pos}
            </option>
          ))}
        </select>{' '}
        {needsById && (
          <input
            aria-label={t('alter_add_by_id_aria')}
            placeholder="by-id"
            data-testid="alter-add-by-id"
            value={byId}
            onChange={(e) => setById(e.target.value)}
          />
        )}{' '}
        <input
          aria-label={t('alter_add_name_aria')}
          placeholder={t('alter_add_name_placeholder')}
          data-testid="alter-add-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />{' '}
        <input
          aria-label={t('alter_add_title_aria')}
          placeholder={t('alter_add_title_placeholder')}
          data-testid="alter-add-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <br />
        <textarea
          aria-label={t('alter_add_prose_aria')}
          data-testid="alter-add-prose"
          value={prose}
          onChange={(e) => setProse(e.target.value)}
        />{' '}
        <button
          type="button"
          data-testid="alter-add-submit"
          disabled={!name.trim() || (needsById && !byId.trim())}
          onClick={() => {
            update((p) =>
              addAlterPart(p, controlId, { position, byId, part: { name, title, prose } }),
            );
            setName('');
            setTitle('');
            setProse('');
          }}
        >
          <Icon name="add" /> {t('alter_add_submit')}
        </button>
      </p>
    </div>
  );
}

/** The tailored control's parts (ADR-0050 §5), params resolved in prose, added parts marked. */
function TailoredParts({
  control,
  tailoring,
}: {
  control: Control;
  tailoring: ControlTailoring | undefined;
}) {
  const { t } = useI18n();
  const added = new Set(tailoring?.addedParts ?? []);
  const labels = useParamLabels();
  const ctx = contextForControl(control);
  const renderParts = (parts: Part[] | undefined): ReactNode =>
    parts?.length ? (
      <ul>
        {parts.map((p, i) => (
          <li key={p.id ?? `${p.name}-${i}`} data-testid="modify-part">
            <code>{p.name}</code>
            {p.title && (
              <>
                {' '}
                <strong>
                  <MarkupView value={p.title} />
                </strong>
              </>
            )}
            {added.has(p) && (
              <small className="modify-part-added" data-testid="modify-part-added">
                {' '}
                <Icon name="add" /> {t('modify_part_added')}
              </small>
            )}
            {p.prose && (
              // Same renderer as <Statement> (ADR-0051 §4): safe HTML with resolved params.
              <div className="statement-prose" dangerouslySetInnerHTML={{ __html: renderProseHtml(p.prose, ctx, labels) }} />
            )}
            {renderParts(p.parts)}
          </li>
        ))}
      </ul>
    ) : null;
  return (
    <div data-testid="modify-tailored-parts">
      <h4>{t('modify_tailored_heading')}</h4>
      {renderParts(control.parts)}
      {(tailoring?.removed ?? []).length > 0 && (
        <ul>
          {tailoring!.removed.map((r, i) => (
            <li key={i} data-testid="modify-removed-item">
              <Icon name="close" /> {t('modify_removed_item', { item: r.itemName, label: r.label })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function diagnosticText(d: ModifyDiagnostic, t: ReturnType<typeof useI18n>['t'], controlsById: ReadonlyMap<string, Control>): string {
  // The control's label, or the id as written when it is not in the set (ADR-0016 §6).
  const nameOf = (id: string) => describeControlRef(id, controlsById.get(normalizeControlIdKey(id))).text;
  switch (d.code) {
    case 'alter-remove-unmatched':
      return t('modify_diag_remove_unmatched', {
        control: nameOf(d.controlId),
        remove: describeRemove(d.remove),
      });
    case 'alter-add-target-unmatched':
      return t('modify_diag_add_target_unmatched', { control: nameOf(d.controlId), id: d.byId });
    case 'alter-control-unmatched':
      return t('modify_diag_control_unmatched', { control: nameOf(d.controlId) });
    case 'set-parameter-unmatched':
      return t('modify_diag_param_unmatched', { id: d.paramId });
  }
}

interface Props {
  profile: Profile;
  /** The profile's resolution (`resolveProfileEffectiveControls`, ADR-0050): the untailored
   * selection drives the editable rows, the tailored set is what each row displays. */
  resolution: ProfileEffectiveResolution;
  /** Present in the editor; absent on the read page. */
  update?: Update;
  /** The editor's full set-parameters list, rendered below the controls. */
  setParametersEditor?: ReactNode;
}

export function ProfileModifyTab({ profile, resolution, update, setParametersEditor }: Props) {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const expanded = useExpandedSet();
  const catalogIndex = useCatalogIndex();
  const controlsById = resolution.untailoredControlsById;
  const hasUnresolved = resolution.hasUnresolved;
  // Unknown controls/params have their own lists below; the rest is listed here (ADR-0050 §4).
  const shownDiagnostics = resolution.diagnostics.filter(
    (d) => d.code === 'alter-remove-unmatched' || d.code === 'alter-add-target-unmatched',
  );
  // Logged once per change, and only when every import resolved: before the workspace has loaded
  // (or with a dangling import) every alter looks unmatched.
  const diagnosticsKey = hasUnresolved ? '[]' : JSON.stringify(resolution.diagnostics);
  useEffect(() => {
    const diagnostics = JSON.parse(diagnosticsKey) as ModifyDiagnostic[];
    if (diagnostics.length === 0) return;
    logger.warn('Profile modify has entries that match nothing', ['ADR-0050'], {
      event: 'profile_modify_unmatched',
      component: 'ProfileModifyTab',
      count: diagnostics.length,
      codes: diagnostics.map((d) => d.code),
    });
  }, [diagnosticsKey]);
  const entries = uniqueCatalogControlEntries(controlsById);
  const rows = entries.filter(([id, c]) => controlMatchesSearch(id, c, filter));
  const alters = profile.modify?.alters ?? [];
  const altersFor = (control: Control) =>
    alters.filter((a) => a.controlId === control.id || controlsById.get(a.controlId) === control);
  const unknown = unresolvedTailoring(profile, controlsById);
  const unknownAlters = alters.filter((a) => unknown.alterControlIds.includes(a.controlId));
  const setParameters = profile.modify?.setParameters ?? [];
  const paramsById = useMemo(
    () => new Map([...controlsById.values()].flatMap((c) => c.params ?? []).map((p) => [p.id, p])),
    [controlsById],
  );

  return (
    <section data-testid="profile-modify">
      <p>
        <small><Icon name="tip" /> {t('modify_intro')}</small>
      </p>
      {hasUnresolved && (
        <p className="artifact-warning" role="status">
          <Icon name="warning" /> {t('modify_unresolved_hint')}
        </p>
      )}
      {shownDiagnostics.length > 0 && (
        <div className="artifact-warning" role="status" data-testid="modify-diagnostics">
          <Icon name="warning" /> {t('modify_diagnostics_heading')}
          <ul>
            {shownDiagnostics.map((d, i) => (
              <li key={i} data-testid="modify-diagnostic">
                {diagnosticText(d, t, resolution.untailoredControlsById)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {entries.length === 0 ? (
        <EmptyTab>{t('modify_no_controls')}</EmptyTab>
      ) : (
        <>
          <Field label={t('control_checklist_filter_label')}>
            <input
              type="search"
              aria-label={t('control_checklist_filter_aria')}
              data-testid="modify-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </Field>
          {rows.map(([id, control]) => {
            const own = altersFor(control);
            const alterCount = own.reduce(
              (n, a) => n + (a.removes?.length ?? 0) + (a.adds?.length ?? 0),
              0,
            );
            const setCount = (control.params ?? []).filter(
              (p) => getSetParameterValues(profile, p.id).length > 0,
            ).length;
            const isOpen = expanded.isExpanded(id);
            return (
              <section
                key={id}
                className="collapsible-section"
                data-testid="modify-control"
                data-control-id={id}
              >
                <button
                  type="button"
                  className="collapsible-toggle"
                  data-testid="modify-control-toggle"
                  aria-expanded={isOpen}
                  onClick={() => expanded.toggle(id)}
                >
                  {isOpen ? '▾' : '▸'} {getControlHeadline(control)}{' '}
                  <small>
                    ·{' '}
                    {t('modify_control_counts', {
                      params: control.params?.length ?? 0,
                      set: setCount,
                      alters: alterCount,
                    })}
                  </small>
                </button>
                {isOpen && (
                  <div className="collapsible-body" data-testid="modify-control-body">
                    <ControlDisplay control={resolution.controlsById.get(id) ?? control} full />
                    <TailoredParts
                      control={resolution.controlsById.get(id) ?? control}
                      tailoring={resolution.tailoring.get(
                        resolution.controlsById.get(id) ?? control,
                      )}
                    />
                    {catalogIndex && (
                      <ProfileAssessment
                        profile={profile}
                        tailored={resolution.controlsById.get(id) ?? control}
                        imported={control}
                        catalog={resolveControl(catalogIndex, control.id)?.control}
                        update={update}
                      />
                    )}
                    {(control.params ?? []).length > 0 && (
                      <>
                        <h4>λ {t('modify_params_heading')}</h4>
                        <ul>
                          {control.params!.map((param) => (
                            <ParamRow
                              key={param.id}
                              param={param}
                              profile={profile}
                              update={update}
                            />
                          ))}
                        </ul>
                      </>
                    )}
                    <h4>{t('modify_alters_heading')}</h4>
                    {own.length === 0 && !update && (
                      <p className="tab-empty">{t('modify_no_alters')}</p>
                    )}
                    <AlterList alters={own} update={update} />
                    {update && <AlterForms controlId={control.id} update={update} />}
                  </div>
                )}
              </section>
            );
          })}
          {rows.length === 0 && <p className="tab-empty">{t('control_checklist_empty')}</p>}
        </>
      )}

      {setParametersEditor ?? (
        <>
          <h3>{t('profile_set_parameters_heading', { count: setParameters.length })}</h3>
          <ul data-testid="profile-detail-set-parameters">
            {setParameters.map((sp, i) => (
              // Index key: set-parameters have no id and param-id is not guaranteed unique.
              <li key={i}>
                λ <ParamRef id={sp.paramId} param={paramsById.get(sp.paramId)} /> = {(sp.values ?? []).join(', ') || '—'}
              </li>
            ))}
          </ul>
        </>
      )}

      {unknown.setParameterIds.length > 0 && !update && (
        <div data-testid="modify-unknown-set-parameters">
          <h3><Icon name="warning" /> {t('modify_unknown_set_parameters')}</h3>
          <ul>
            {unknown.setParameterIds.map((id, i) => (
              <li key={`${id}-${i}`}>
                <code>{id}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {unknownAlters.length > 0 && (
        <div data-testid="modify-unknown-alters">
          <h3><Icon name="warning" /> {t('modify_unknown_alters')}</h3>
          <ul>
            {unknownAlters.map((a) => (
              <li key={a.controlId} data-testid="alter-unknown-item">
                <code>
                  <ControlRef reference={a.controlId} lookedUp />
                </code>
                <AlterList alters={[a]} />
                {update && (
                  <button
                    type="button"
                    data-testid="alter-unknown-remove"
                    onClick={() => update((p) => removeAlter(p, a.controlId))}
                  >
                    <Icon name="delete" /> {t('alter_unknown_remove')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
