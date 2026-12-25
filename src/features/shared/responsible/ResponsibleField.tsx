// "Responsible": which role, and who of it if one wants to say so (ADR-0099 §1). The same field for documents, systems, requirements,
// components and tasks. It hands out a change of list and metadata together, so a reference never leads nowhere.
// Decision IDs: ADR-0099, ADR-0100, ADR-0003, ADR-0082.
import { useState } from 'react';
import type { Metadata, Party } from '@/models/oscalBase';
import { personToParty } from '@/models/people';
import { changeResponsible, peopleOf, removeResponsible, type Responsible, type ResponsibleForm, type ResponsibleState } from '@/models/responsible';
import { documentRoles, newRoleId, OSCAL_ROLES, rolesFor, type RolePlace } from '@/models/roles';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';
import { useRoleNames } from './useRoles';
import './responsible.css';

const OTHER = '+';

interface Props {
  metadata: Metadata;
  value: readonly Responsible[] | undefined;
  form: ResponsibleForm;
  /** Which roles to offer. Absent: only roles and parties the document defines itself (its metadata). */
  place?: RolePlace;
  /** What somebody is responsible for, to name the controls. */
  subject?: string;
  onChange: (change: (state: ResponsibleState) => ResponsibleState) => void;
  testId: string;
}

export function ResponsibleField({ metadata, value = [], form, place, subject = '', onChange, testId }: Props) {
  const { t } = useI18n();
  const { directory, nameOf } = useRoleNames(metadata);
  const defined = metadata.roles ?? [];
  const only = place && rolesFor(place).length === 1 ? rolesFor(place)[0]! : undefined;
  const [roleId, setRoleId] = useState(only ?? '');
  const [otherTitle, setOtherTitle] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(only ? value.flatMap((r) => r.partyUuids ?? []) : []));

  const parties: Party[] = place
    ? [...(metadata.parties ?? []).filter((p) => p.type === 'person'), ...directory.people.filter((p) => !metadata.parties?.some((x) => x.uuid === p.uuid)).map(personToParty)]
    : (metadata.parties ?? []);
  const groups: [label: string, roles: string[]][] = [];
  if (place && !only) {
    const known = [...new Set([...documentRoles(metadata).map((r) => r.id), ...directory.roles.map((r) => r.id)])].filter((id) => !OSCAL_ROLES.includes(id));
    groups.push([t('resp_roles_own'), known], [t('resp_roles_oscal'), [...rolesFor(place)]]);
  }
  // In its own metadata a document has one entry per role; elsewhere choosing it again changes the entry.
  const unassigned = defined.filter((r) => !value.some((x) => x.roleId === r.id));
  const offered = place !== undefined || (unassigned.length > 0 && parties.length > 0);

  function choose(id: string) {
    setRoleId(id);
    const entry = value.find((r) => r.roleId === id);
    setChosen(new Set(place && entry ? peopleOf({ metadata, list: value }, entry).map((p) => p.uuid) : []));
  }
  const toggle = (uuid: string) =>
    setChosen((before) => {
      const next = new Set(before);
      if (!next.delete(uuid)) next.add(uuid);
      return next;
    });

  const title = roleId === OTHER ? otherTitle.trim() : roleId && nameOf(roleId);
  const people = parties.filter((p) => chosen.has(p.uuid));
  const ready = title !== '' && (place !== undefined || people.length > 0) && !(only && people.length === 0);
  function add() {
    if (!ready) return;
    const same = [...defined, ...directory.roles].find((r) => r.title === title);
    const id = roleId === OTHER ? (same?.id ?? newRoleId(title, [...defined, ...directory.roles].map((r) => r.id).concat(OSCAL_ROLES))) : roleId;
    onChange((state) => changeResponsible(state, { id, title }, people, form));
    if (!only) choose('');
    setOtherTitle('');
  }

  const boxes = (
    <div className="responsible-people">
      {parties.map((p) => (
        <label key={p.uuid}>
          <input type="checkbox" checked={chosen.has(p.uuid)} onChange={() => toggle(p.uuid)} /> {p.name}
        </label>
      ))}
    </div>
  );

  return (
    <div data-testid={testId} className="responsible">
      <ul className="icon-list">
        {value.map((entry) => (
          <li key={entry.roleId} data-testid={`${testId}-item`} data-role-id={entry.roleId}>
            <Icon name="role" /> <strong>{nameOf(entry.roleId)}</strong>
            <Names metadata={metadata} list={value} entry={entry} all={!place} />{' '}
            <IconButton icon="close" label={t('md_remove_responsible_party', { roleId: entry.roleId })} onClick={() => onChange((state) => removeResponsible(state, entry.roleId))} />
          </li>
        ))}
      </ul>
      {!offered ? (
        <p data-testid={`${testId}-guidance`}>
          <small>{t(defined.length === 0 || parties.length === 0 ? 'md_rp_guidance_need_both' : 'md_rp_guidance_all_assigned')}</small>
        </p>
      ) : (
        <div className="fields fields--bar">
          {!only && (
            <Field label={t('resp_role')}>
              <select data-testid={`${testId}-role`} aria-label={subject ? t('resp_role_for', { subject }) : undefined} value={roleId} onChange={(e) => choose(e.target.value)}>
                <option value="">{t('md_rp_role_placeholder')}</option>
                {!place &&
                  unassigned.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} ({r.id})
                    </option>
                  ))}
                {groups
                  .filter(([, roles]) => roles.length > 0)
                  .map(([label, roles]) => (
                    <optgroup key={label} label={label}>
                      {roles.map((id) => (
                        <option key={id} value={id}>
                          {nameOf(id)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                {place && <option value={OTHER}>{t('resp_role_other')}</option>}
              </select>
            </Field>
          )}
          {roleId === OTHER && (
            <Field label={t('resp_role_title')}>
              <input data-testid={`${testId}-other`} value={otherTitle} onChange={(e) => setOtherTitle(e.target.value)} />
            </Field>
          )}
          {parties.length > 0 &&
            (place && !only ? (
              // Mostly a role is enough: the people stay out of the way until somebody wants them.
              <details data-testid={`${testId}-parties`} open={chosen.size > 0 || undefined}>
                <summary>{t('resp_people')}</summary>
                {boxes}
              </details>
            ) : (
              <fieldset data-testid={`${testId}-parties`}>
                <legend>{t(place ? 'resp_people' : 'md_parties_heading')}</legend>
                {boxes}
              </fieldset>
            ))}
          {only && parties.length === 0 ? (
            <p>
              <small>{t('resp_no_people')}</small>
            </p>
          ) : (
            <button type="button" data-testid={`${testId}-add`} disabled={!ready} onClick={add}>
              <Icon name="add" /> {t(place ? 'resp_assign' : 'md_assign_responsible_party')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Names({ metadata, list, entry, all }: { metadata: Metadata; list: readonly Responsible[]; entry: Responsible; all: boolean }) {
  const named = all ? (entry.partyUuids ?? []).map((uuid) => metadata.parties?.find((p) => p.uuid === uuid)?.name ?? uuid) : peopleOf({ metadata, list }, entry).map((p) => p.name ?? p.uuid);
  return named.length > 0 ? <>: {named.join(', ')}</> : null;
}

/** Read only: "Leitung IT: Erika Muster · Haustechnik". Nothing without anybody. */
export function ResponsibleView({ metadata, value, testId }: { metadata: Metadata; value: readonly Responsible[] | undefined; testId?: string }) {
  const { t } = useI18n();
  const { nameOf } = useRoleNames(metadata);
  if (!value?.length) return null;
  return (
    <div data-testid={testId} className="responsible-view">
      <small>
        <Icon name="role" label={t('resp_heading')} />{' '}
        {value.map((entry, i) => (
          <span key={entry.roleId}>
            {i > 0 && ' · '}
            {nameOf(entry.roleId)}
            <Names metadata={metadata} list={value} entry={entry} all={false} />
          </span>
        ))}
      </small>
    </div>
  );
}
