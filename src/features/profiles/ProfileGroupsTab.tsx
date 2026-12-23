// Profile "Groups" tab (ADR-0047 §6, PO Q4): the merge strategy — structure as-is / flat / custom —
// and, for custom, groups (nested) holding controls of the resolved set. An imported `combine` is
// kept and shown; TALOS never sets one (1.2.3 allows only an empty `combine`). Custom root
// `insert-controls` are kept and shown, not edited. Decision IDs: ADR-0047, ADR-0032, ADR-0062.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { GroupHeading } from '@/features/shared/GroupHeading';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ControlRef } from '@/features/shared/ControlRef';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { ControlSelectionChecklist } from './ControlSelectionChecklist';
import {
  addGroup,
  getGroupControlIds,
  getMergeStructure,
  newGroupIdentity,
  removeGroup,
  setGroupControls,
  setMergeStructure,
  updateGroup,
} from '@/models/profileTailoring';
import { getLabel } from '@/models/readableId';
import type { MergeStructure, Profile, ProfileGroup } from '@/models/profile';
import type { Control } from '@/models/control';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

type Update = (fn: (p: Profile) => Profile) => void;
const STRUCTURES: MergeStructure[] = ['as-is', 'flat', 'custom'];

function GroupControls({
  ids,
  controlsById,
}: {
  ids: string[];
  controlsById: Map<string, Control>;
}) {
  const { t } = useI18n();
  if (ids.length === 0) return <p className="tab-empty">{t('merge_group_no_controls')}</p>;
  return (
    <ul>
      {ids.map((id) => {
        const c = controlsById.get(id);
        return (
          <li key={id}>
            {c ? (
              <ControlDisplay control={c} full />
            ) : (
              <code>
                <ControlRef reference={id} />
              </code>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function GroupView({
  groups,
  controlsById,
}: {
  groups: ProfileGroup[];
  controlsById: Map<string, Control>;
}) {
  return (
    <>
      {groups.map((g, i) => (
        <section
          key={`${g.id ?? ''}-${i}`}
          className="collapsible-section"
          data-testid="custom-group"
        >
          <div className="collapsible-body">
            <strong>
              <GroupHeading group={g} />
            </strong>
            <GroupControls ids={getGroupControlIds(g)} controlsById={controlsById} />
            {g.groups?.length ? <GroupView groups={g.groups} controlsById={controlsById} /> : null}
          </div>
        </section>
      ))}
    </>
  );
}

function GroupEditor({
  group,
  path,
  controlsById,
  update,
}: {
  group: ProfileGroup;
  path: number[];
  controlsById: Map<string, Control>;
  update: Update;
}) {
  const { t } = useI18n();
  const ids = getGroupControlIds(group);
  // A new (empty) group opens its control picker; one that already holds controls starts closed —
  // each picker lists the whole resolved set.
  const [pickerOpen, setPickerOpen] = useState(() => ids.length === 0);
  return (
    <section className="collapsible-section" data-testid="custom-group">
      <div className="collapsible-body">
        <div className="fields fields--bar">
        <Field label={t('merge_group_title')}>
          <input
            data-testid="custom-group-title"
            value={group.title}
            onChange={(e) => update((p) => updateGroup(p, path, { title: e.target.value }))}
          />
        </Field>
        <Field label={t('merge_group_label')} hint={t('merge_group_hint')}>
          <input
            data-testid="custom-group-label"
            title={group.id ? t('control_ref_id', { id: group.id }) : undefined}
            value={getLabel(group.props) ?? ''}
            onChange={(e) => update((p) => updateGroup(p, path, { label: e.target.value }))}
          />
        </Field>
        <button
          type="button"
          data-testid="custom-group-remove"
          onClick={() => update((p) => removeGroup(p, path))}
        >
          <Icon name="delete" /> {t('merge_group_remove')}
        </button>
        </div>
        <p>
          <button
            type="button"
            className="collapsible-toggle"
            data-testid="custom-group-controls-toggle"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((o) => !o)}
          >
            {pickerOpen ? '▾' : '▸'} {t('merge_group_controls', { count: ids.length })}
          </button>
        </p>
        {pickerOpen &&
          (controlsById.size > 0 ? (
            <ControlSelectionChecklist
              controlsById={controlsById}
              selectedIds={new Set(ids)}
              onChange={(next) => update((p) => setGroupControls(p, path, [...next]))}
              dataTestId="custom-group-controls"
              offerWithdrawn
            />
          ) : (
            <p className="tab-empty">{t('modify_no_controls')}</p>
          ))}
        {(group.groups ?? []).map((sub, i) => (
          <GroupEditor
            key={i}
            group={sub}
            path={[...path, i]}
            controlsById={controlsById}
            update={update}
          />
        ))}
        <button
          type="button"
          data-testid="custom-group-add-sub"
          onClick={() => update((p) => addGroup(p, path, { title: '', ...newGroupIdentity() }))}
        >
          <Icon name="add" /> {t('merge_group_add_sub')}
        </button>
      </div>
    </section>
  );
}

interface Props {
  profile: Profile;
  controlsById: Map<string, Control>;
  /** Present in the editor; absent on the read page. */
  update?: Update;
}

export function ProfileGroupsTab({ profile, controlsById, update }: Props) {
  const { t } = useI18n();
  const structure = getMergeStructure(profile);
  const groups = profile.merge?.custom?.groups ?? [];
  const rootIds = (profile.merge?.custom?.insertControls ?? []).flatMap((ins) =>
    (ins.includeControls ?? []).flatMap((s) => s.withIds ?? []),
  );
  const combine = profile.merge?.combine?.method;

  function chooseStructure(next: MergeStructure) {
    if (!update || next === structure) return;
    if (
      structure === 'custom' &&
      groups.length > 0 &&
      !globalThis.confirm(t('merge_leave_custom_confirm', { count: groups.length }))
    )
      return;
    update((p) => setMergeStructure(p, next));
  }

  return (
    <section data-testid="profile-groups">
      <p>
        <small><Icon name="tip" /> {t('merge_intro')}</small>
      </p>
      {update ? (
        <fieldset>
          <legend>{t('merge_structure_label')}</legend>
          {STRUCTURES.map((s) => (
            <label key={s}>
              <input
                type="radio"
                name="merge-structure"
                data-testid={`merge-structure-${s}`}
                checked={structure === s}
                onChange={() => chooseStructure(s)}
              />{' '}
              {t(`merge_structure_${s.replace('-', '_')}`)}
            </label>
          ))}
        </fieldset>
      ) : (
        <p>
          {t('merge_structure_label')}:{' '}
          <strong data-testid="merge-structure-value">
            {t(`merge_structure_${structure.replace('-', '_')}`)}
          </strong>
        </p>
      )}
      {combine && (
        <p>
          <small>
            {t('merge_combine_label')}: <code data-testid="merge-combine-value">{combine}</code> —{' '}
            {t('merge_combine_kept')}
          </small>
        </p>
      )}
      {structure === 'custom' && (
        <>
          {groups.length === 0 && <EmptyTab>{t('merge_no_groups')}</EmptyTab>}
          {update ? (
            groups.map((g, i) => (
              <GroupEditor
                key={i}
                group={g}
                path={[i]}
                controlsById={controlsById}
                update={update}
              />
            ))
          ) : (
            <GroupView groups={groups} controlsById={controlsById} />
          )}
          {update && (
            <button
              type="button"
              data-testid="custom-group-add"
              onClick={() => update((p) => addGroup(p, null, { title: '', ...newGroupIdentity() }))}
            >
              <Icon name="add" /> {t('merge_group_add')}
            </button>
          )}
          {rootIds.length > 0 && (
            <>
              <h4>{t('merge_root_controls')}</h4>
              <GroupControls ids={rootIds} controlsById={controlsById} />
            </>
          )}
        </>
      )}
    </section>
  );
}
