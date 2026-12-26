// The step "Who is responsible?" of the bootstrap assistant (ADR-0099 §2–§3): one row per practice or family; what is within a practice
// follows it until it gets its own. Closed until somebody wants it, as it is optional; how many have a role, and suggestions for the others, stand
// above it (ADR-0107). Decision IDs: ADR-0099, ADR-0107, ADR-0079, ADR-0082.
import { useId, useState } from 'react';
import { ControlRef } from '@/features/shared/ControlRef';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { omit } from '@/models/omit';
import { getReadableId } from '@/models/readableId';
import type { PeopleParam, ResponsibilityRow } from '@/models/peopleParams';
import { useI18n } from '@/shared/i18n';
import { Field } from '@/shared/form/Field';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { keyOf, rolesOf } from './responsibilities';
import type { ResponsibilityChoices } from './useResponsibilities';
import './responsibilityStep.css';

function RolesPicker({ row, param, subject, state }: { row: ResponsibilityRow; param: PeopleParam; subject: string; state: ResponsibilityChoices }) {
  const { t } = useI18n();
  const { choices, setChoices, nameOf, roles } = state;
  const { ids, inherited } = rolesOf(row, param, choices);
  const key = keyOf(param);
  const set = (next: string[] | undefined) =>
    setChoices((c) => {
      const others = omit(c.roles, key);
      // A practice without roles is not chosen; within one, an empty list says "open".
      const drop = next === undefined || (next.length === 0 && param.kind !== 'within');
      return { ...c, roles: drop ? others : { ...others, [key]: next } };
    });
  return (
    <div className="roles-picker" data-testid="resp-roles" data-param={key} data-inherited={inherited}>
      {ids.map((id) => (
        <span key={id} className="role-chip">
          {nameOf(id)} <IconButton icon="close" label={t('bootstrap_resp_remove', { role: nameOf(id), subject })} onClick={() => set(ids.filter((x) => x !== id))} />
        </span>
      ))}
      {inherited && ids.length > 0 && <small>{t('bootstrap_resp_inherited')}</small>}
      <select aria-label={t('bootstrap_resp_add', { subject })} value="" onChange={(e) => e.target.value && set([...ids, e.target.value])}>
        <option value="">{t('bootstrap_resp_add_option')}</option>
        {roles
          .filter((id) => !ids.includes(id))
          .map((id) => (
            <option key={id} value={id}>
              {nameOf(id)}
            </option>
          ))}
      </select>
      {param.kind === 'within' && !inherited && row.lead && (
        <button type="button" onClick={() => set(undefined)}>
          <Icon name="reset" /> {t('bootstrap_resp_follow')}
        </button>
      )}
    </div>
  );
}

function Further({ row, params, state }: { row: ResponsibilityRow; params: readonly PeopleParam[]; state: ResponsibilityChoices }) {
  return (
    <ul className="icon-list">
      {params.map((param) => (
        <li key={keyOf(param)}>
          <ControlRef reference={param.control.id} control={param.control} lookedUp /> <small>„{param.label}“</small>
          <RolesPicker row={row} param={param} subject={getReadableId(param.control)} state={state} />
        </li>
      ))}
    </ul>
  );
}

function Level({ param, state }: { param: PeopleParam; state: ResponsibilityChoices }) {
  const { t } = useI18n();
  const chosen = state.choices.levels[keyOf(param)] ?? [];
  const toggle = (choice: string) =>
    state.setChoices((c) => {
      const next = param.choices!.filter((x) => (x === choice ? !chosen.includes(x) : chosen.includes(x)));
      const others = omit(c.levels, keyOf(param));
      return { ...c, levels: next.length > 0 ? { ...others, [keyOf(param)]: next } : others };
    });
  return (
    <fieldset data-testid="resp-level">
      <legend>{t('bootstrap_resp_level')}</legend>
      {param.choices!.map((choice) => (
        <label key={choice}>
          <input type="checkbox" checked={chosen.includes(choice)} onChange={() => toggle(choice)} /> {choice}
        </label>
      ))}
    </fieldset>
  );
}

export function ResponsibilityStep({ state, onProfile }: { state: ResponsibilityChoices; onProfile: boolean }) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const hint = useId();
  const [shown, setShown] = useState(false);
  const [filled, setFilled] = useState(0);
  const { rows, open, suggestions } = state;
  if (rows.length === 0) return null;
  const families = rows.some((r) => r.recipients || r.level);
  const kind = families ? 'families' : 'practices';
  const suggested = Object.keys(suggestions).length;
  const fillIn = () => {
    state.setChoices((c) => ({ ...c, roles: { ...c.roles, ...suggestions } }));
    setFilled(suggested);
    setShown(true); // to be checked
  };
  const add = () => {
    state.addRole(title);
    setTitle('');
  };
  return (
    <fieldset data-testid="bootstrap-responsibilities">
      <legend>{t('bootstrap_step_resp')}</legend>
      <p>
        <small>
          {t('bootstrap_resp_intro')} {onProfile && t('bootstrap_resp_nist')} {state.startedFromEarlier && t('bootstrap_resp_again')}
        </small>
      </p>
      <p data-testid="resp-state">
        {t(`bootstrap_resp_state_${kind}`, { done: rows.length - open.length, total: rows.length })} {open.length > 0 && t('bootstrap_resp_without', { list: open.map((r) => r.key).join(', ') })}
      </p>
      {suggested > 0 && (
        <p>
          <button type="button" data-testid="resp-suggest" aria-describedby={hint} onClick={fillIn}>
            <Icon name="tip" /> {t('bootstrap_resp_suggest', { count: suggested })}
          </button>{' '}
          <small id={hint}>{t('bootstrap_resp_suggest_hint')}</small>
        </p>
      )}
      <p role="status" data-testid="resp-suggested">
        {filled > 0 && t('bootstrap_resp_suggested')}
      </p>
      <details open={shown} onToggle={(e) => setShown(e.currentTarget.open)}>
        <summary data-testid="resp-open">{t('bootstrap_resp_show', { count: rows.length })}</summary>
        <div className="fields fields--bar">
          <Field label={t('bootstrap_resp_new_role')} hint={t('bootstrap_resp_new_role_hint')}>
            <input
              data-testid="resp-new-role"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
            />
          </Field>
          <button type="button" data-testid="resp-new-role-add" disabled={!title.trim()} onClick={add}>
            <Icon name="add" /> {t('md_add_role')}
          </button>
        </div>
        <StackableTable testId="resp-table" compact="named" columns={[t(families ? 'bootstrap_resp_col_family' : 'bootstrap_resp_col_practice'), t('resp_heading'), t('bootstrap_resp_col_more')]}>
          {rows.map((row) => (
            <StackRow key={row.key} data-testid="resp-row" data-practice={row.key}>
              <StackCell label={t(families ? 'bootstrap_resp_col_family' : 'bootstrap_resp_col_practice')}>
                <strong>{row.key}</strong> {row.title !== row.key && row.title}
              </StackCell>
              <StackCell label={t('resp_heading')}>{row.lead ? <RolesPicker row={row} param={row.lead} subject={row.title} state={state} /> : '—'}</StackCell>
              <StackCell label={t('bootstrap_resp_col_more')}>
                {row.officer && (
                  <div>
                    {t('bootstrap_resp_officer')}
                    <RolesPicker row={row} param={row.officer} subject={getReadableId(row.officer.control)} state={state} />
                  </div>
                )}
                {row.recipients && (
                  <div>
                    {t('bootstrap_resp_recipients')}
                    <RolesPicker row={row} param={row.recipients} subject={`${row.title}: ${t('bootstrap_resp_recipients')}`} state={state} />
                  </div>
                )}
                {row.level && <Level param={row.level} state={state} />}
                {row.within.length + row.named.length > 0 && (
                  <details data-testid="resp-within">
                    <summary>{row.within.length === 0 ? t('bootstrap_resp_only_named', { count: row.named.length }) : t(`bootstrap_resp_within${row.within.length === 1 ? '_one' : ''}`, { count: row.within.length })}</summary>
                    <Further row={row} params={row.within} state={state} />
                    {row.named.length > 0 && (
                      <>
                        <small>{t('bootstrap_resp_named')}</small>
                        <Further row={row} params={row.named} state={state} />
                      </>
                    )}
                  </details>
                )}
              </StackCell>
            </StackRow>
          ))}
        </StackableTable>
      </details>
    </fieldset>
  );
}
