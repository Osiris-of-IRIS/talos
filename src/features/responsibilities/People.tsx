// The people of the workspace, the roles they have, and what TALOS writes to them (ADR-0100 §1–§2). Decision IDs: ADR-0100, ADR-0096.
import { useState } from 'react';
import { downloadTextFile } from '@/data/fileIo';
import { changePeople } from '@/data/peopleStore';
import { dutiesOf, type Duty } from '@/data/responsibilityOverview';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { useRoleNames } from '@/features/shared/responsible/useRoles';
import { isEmail, withoutPerson, withPerson, type Person } from '@/models/people';
import { OSCAL_ROLES } from '@/models/roles';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { mailtoLink, makeRequest } from './exchange';

/** So many duties are named in the mail; the file has all of them. */
const IN_MAIL = 8;
const emptyPerson = () => ({ uuid: '', name: '', email: '', roleIds: [] as string[] });

export function People({ duties }: { duties: Duty[] }) {
  const { t } = useI18n();
  const { directory, nameOf: knownName } = useRoleNames();
  const [draft, setDraft] = useState(emptyPerson);
  const saved = useUnsavedChanges(draft);
  const titleOf = (id: string) => duties.find((d) => d.roleId === id)?.roleTitle;
  const nameOf = (id: string) => titleOf(id) ?? knownName(id);
  // Roles in use first; the others of OSCAL after them.
  const roleIds = [...new Set([...duties.map((d) => d.roleId), ...directory.roles.map((r) => r.id), ...directory.people.flatMap((p) => p.roleIds), ...OSCAL_ROLES])];

  const ready = draft.name.trim() !== '' && (!draft.email.trim() || isEmail(draft.email));

  async function save() {
    const name = draft.name.trim();
    if (!ready) return;
    const email = draft.email.trim();
    const person: Person = { uuid: draft.uuid || globalThis.crypto.randomUUID(), name, ...(email ? { email } : {}), roleIds: draft.roleIds };
    await changePeople((d) => withPerson(d, person));
    setDraft(emptyPerson());
    saved();
  }
  const toggle = (id: string) => setDraft((d) => ({ ...d, roleIds: d.roleIds.includes(id) ? d.roleIds.filter((x) => x !== id) : [...d.roleIds, id] }));

  const letter = (person: Person, own: Duty[]) =>
    [
      t('people_mail_hello', { name: person.name }),
      '',
      // First what to do: a mail program may cut the rest.
      t('people_mail_answer'),
      `${globalThis.location.href.split('#')[0]}#/responsibilities/answer`,
      '',
      t('people_mail_intro', { count: own.length }),
      ...own.slice(0, IN_MAIL).map((d) => `- ${d.title} (${d.document.title})`),
      ...(own.length > IN_MAIL ? [`- ${t('people_mail_more', { count: own.length - IN_MAIL })}`] : []),
    ].join('\n');

  return (
    <>
      <p>
        <small>{t('people_intro')}</small>
      </p>
      {directory.people.length > 0 && (
        <StackableTable testId="people-table" compact="named" columns={[t('people_col_name'), t('md_roles_heading'), t('people_col_duties'), t('people_col_tell')]}>
          {directory.people.map((person) => {
            const own = dutiesOf(person, duties);
            return (
              <StackRow key={person.uuid} data-testid="person">
                <StackCell label={t('people_col_name')}>
                  <strong>{person.name}</strong> {person.email && <small>{person.email}</small>}{' '}
                  <IconButton icon="edit" label={t('people_edit', { name: person.name })} onClick={() => setDraft({ ...person, email: person.email ?? '' })} />
                  <IconButton icon="delete" label={t('people_remove', { name: person.name })}
                    onClick={() => globalThis.confirm(t('people_remove_confirm', { name: person.name })) && void changePeople((d) => withoutPerson(d, person.uuid))} />
                </StackCell>
                <StackCell label={t('md_roles_heading')}>{person.roleIds.map(nameOf).join(', ') || '—'}</StackCell>
                <StackCell label={t('people_col_duties')} data-testid="person-duties">{own.length}</StackCell>
                <StackCell label={t('people_col_tell')}>
                  {own.length > 0 && (
                    <span className="button-row">
                      <button
                        type="button"
                        data-testid="person-file"
                        onClick={() => downloadTextFile(JSON.stringify(makeRequest(person, duties, person.roleIds.map(nameOf), nameOf), null, 2), `talos-${person.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`)}
                      >
                        <Icon name="download" /> {t('people_file')}
                      </button>
                      {person.email && (
                        <a className="button-link" data-testid="person-mail" href={mailtoLink(person.email, t('people_mail_subject'), letter(person, own))}>
                          <Icon name="email" /> {t('people_mail')}
                        </a>
                      )}
                    </span>
                  )}
                </StackCell>
              </StackRow>
            );
          })}
        </StackableTable>
      )}
      <fieldset data-testid="person-form">
        <legend>{t(draft.uuid ? 'people_change' : 'people_add')}</legend>
        <div className="fields">
          <Field label={t('people_col_name')}>
            <input data-testid="person-name" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
          </Field>
          <Field label={t('common_email')} optional>
            <input type="email" data-testid="person-email" value={draft.email} onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} />
          </Field>
        </div>
        <fieldset className="person-roles">
          <legend>{t('md_roles_heading')}</legend>
          {roleIds.map((id) => (
            <label key={id}>
              <input type="checkbox" checked={draft.roleIds.includes(id)} onChange={() => toggle(id)} /> {nameOf(id)}
            </label>
          ))}
        </fieldset>
        <p className="button-row">
          <button type="button" data-testid="person-save" disabled={!ready} onClick={() => void save()}>
            <Icon name="save" /> {t('common_save')}
          </button>
          {(draft.uuid || draft.name || draft.email || draft.roleIds.length > 0) && (
            <button type="button" onClick={() => setDraft(emptyPerson())}>
              {t('common_cancel')}
            </button>
          )}
        </p>
      </fieldset>
    </>
  );
}
