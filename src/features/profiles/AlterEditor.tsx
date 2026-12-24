// What a profile removes from a control and adds to it (OSCAL `alter`): the list, and the forms for a new entry.
// Decision IDs: ADR-0047, ADR-0050, ADR-0089.
import { useState } from 'react';
import { externalizeLink } from '@/models/backMatter';
import type { Alter, AlterAdd, AlterPosition, Profile } from '@/models/profile';
import { REMOVE_CRITERIA, addAlterItem, addAlterRemove, alterAddOf, describeRemove, removeAlterAdd, removeAlterRemove, type AlterItemInput } from '@/models/profileTailoring';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { Field } from '@/shared/form/Field';
import { Icon } from '@/shared/icon/Icon';

export type Update = (fn: (p: Profile) => Profile) => void;

type Criterion = (typeof REMOVE_CRITERIA)[number][0];
/** The kinds of item a control has; OSCAL also names two of mapping collections. */
const ITEM_NAMES = ['part', 'prop', 'link', 'param'] as const;
const ADD_KINDS = ['part', 'prop', 'link', 'param', 'title'] as const;
type AddKind = (typeof ADD_KINDS)[number];
const INSIDE: AlterPosition[] = ['starting', 'ending'];
const ANYWHERE: AlterPosition[] = [...INSIDE, 'before', 'after'];

/** Everything one `add` brings. */
function AddedItems({ add }: { add: AlterAdd }) {
  const { t } = useI18n();
  return (
    <>
      {add.title && (
        <span>
          {t('alter_kind_title')} <MarkupView value={add.title} />{' '}
        </span>
      )}
      {(add.params ?? []).map((p) => (
        <span key={p.id}>
          λ <code>{p.id}</code> {p.label && <MarkupView value={p.label} />}{' '}
        </span>
      ))}
      {(add.props ?? []).map((p, i) => (
        <span key={`${p.name}-${i}`} title={p.ns}>
          <Icon name="tag" /> <code>{p.name}</code> = {p.value}{' '}
        </span>
      ))}
      {(add.links ?? []).map((l, i) => (
        <span key={`${l.href}-${i}`} title={l.href}>
          <Icon name="link" /> {l.text ? <MarkupView value={l.text} /> : l.href}{' '}
        </span>
      ))}
      {(add.parts ?? []).map((p, i) => (
        <span key={i}>
          <code>{p.name}</code> {p.title && <MarkupView value={p.title} />} {p.prose && <MarkupView value={p.prose} />}{' '}
        </span>
      ))}
    </>
  );
}

export function AlterList({ alters, update }: { alters: Alter[]; update?: Update }) {
  const { t } = useI18n();
  return (
    <ul>
      {alters.flatMap((a) => [
        ...(a.removes ?? []).map((r, i) => (
          <li key={`${a.controlId}-r-${i}`} data-testid="alter-remove-item">
            <Icon name="close" /> {t('alter_remove_label')} {describeRemove(r)}{' '}
            {update && (
              <button type="button" data-testid="alter-remove-delete" onClick={() => update((p) => removeAlterRemove(p, a.controlId, i))}>
                <Icon name="delete" /> {t('common_remove')}
              </button>
            )}
          </li>
        )),
        ...(a.adds ?? []).map((add, i) => (
          <li key={`${a.controlId}-a-${i}`} data-testid="alter-add-item">
            <Icon name="add" /> {t('alter_add_label')} {add.position ?? 'ending'}
            {add.byId && <> {add.byId}</>}: <AddedItems add={add} />
            {update && (
              <button type="button" data-testid="alter-add-delete" onClick={() => update((p) => removeAlterAdd(p, a.controlId, i))}>
                <Icon name="delete" /> {t('common_remove')}
              </button>
            )}
          </li>
        )),
      ])}
    </ul>
  );
}

function RemoveForm({ controlId, update }: { controlId: string; update: Update }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<Criterion>('by-name');
  const [value, setValue] = useState('');
  const [item, setItem] = useState<string>(ITEM_NAMES[0]);
  const [ns, setNs] = useState('');
  const byItem = kind === 'by-item-name';
  const complete = byItem || value.trim() !== '';
  return (
    <div className="fields fields--bar">
      <Field label={t('alter_remove_kind_aria')}>
        <select data-testid="alter-remove-kind" value={kind} onChange={(e) => setKind(e.target.value as Criterion)}>
          {REMOVE_CRITERIA.map(([k]) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </Field>
      {byItem ? (
        <>
          <Field label={t('alter_remove_item_label')}>
            <select data-testid="alter-remove-item-name" value={item} onChange={(e) => setItem(e.target.value)}>
              {ITEM_NAMES.map((name) => (
                <option key={name} value={name}>
                  {t(`alter_kind_${name}`)} ({name})
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('alter_remove_ns_label')} optional>
            <input data-testid="alter-remove-ns" value={ns} onChange={(e) => setNs(e.target.value)} />
          </Field>
        </>
      ) : (
        <Field label={t('alter_remove_value_aria')}>
          <input data-testid="alter-remove-value" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      )}
      <button
        type="button"
        data-testid="alter-remove-add"
        disabled={!complete}
        onClick={() => {
          const key = REMOVE_CRITERIA.find(([k]) => k === kind)![1];
          update((p) => addAlterRemove(p, controlId, byItem ? { byItemName: item, byNs: ns } : { [key]: value }));
          setValue('');
          setNs('');
        }}
      >
        <Icon name="close" /> {t('alter_remove_add')}
      </button>
    </div>
  );
}

const EMPTY = { byId: '', name: '', value: '', ns: '', href: '', rel: 'reference', title: '', prose: '' };

function inputOf(kind: AddKind, position: AlterPosition, f: typeof EMPTY): AlterItemInput {
  const { byId } = f;
  const inside = position === 'starting' ? 'starting' : 'ending';
  switch (kind) {
    case 'part':
      return { kind, position, byId, name: f.name, title: f.title, prose: f.prose };
    case 'param':
      return { kind, position, byId, id: f.name, label: f.title };
    case 'prop':
      return { kind, position: inside, byId, name: f.name, value: f.value, ns: f.ns };
    case 'link':
      return { kind, position: inside, byId, href: f.href, rel: f.rel, text: f.title };
    case 'title':
      return { kind, byId, title: f.title };
  }
}

function AddForm({ controlId, update }: { controlId: string; update: Update }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<AddKind>('part');
  const [chosen, setPosition] = useState<AlterPosition>('ending');
  const [fields, setFields] = useState(EMPTY);
  const positions = kind === 'part' || kind === 'param' ? ANYWHERE : INSIDE;
  const position = positions.includes(chosen) ? chosen : 'ending';
  const nextTo = kind !== 'title' && (position === 'before' || position === 'after');
  const input = inputOf(kind, position, fields);
  const text = (key: keyof typeof EMPTY, testId: string, label: string, optional = false) => (
    <Field label={label} optional={optional}>
      <input data-testid={testId} value={fields[key]} onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))} />
    </Field>
  );

  function add() {
    update((p) => {
      if (input.kind !== 'link') return addAlterItem(p, controlId, input);
      // A web address goes into the back-matter, like every other link (ADR-0015).
      const next = structuredClone(p);
      return addAlterItem(next, controlId, { ...input, href: externalizeLink(next, { href: input.href, ...(input.text?.trim() ? { text: input.text } : {}) }).href });
    });
    setFields(EMPTY);
  }

  return (
    <div className="fields fields--bar">
      <Field label={t('alter_add_kind_label')}>
        <select
          data-testid="alter-add-kind"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as AddKind);
            setFields(EMPTY);
          }}
        >
          {ADD_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`alter_kind_${k}`)}
            </option>
          ))}
        </select>
      </Field>
      {kind !== 'title' && (
        <Field label={t('alter_add_position_label')}>
          <select data-testid="alter-add-position" value={position} onChange={(e) => setPosition(e.target.value as AlterPosition)}>
            {positions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
      )}
      {text('byId', 'alter-add-by-id', t(nextTo ? 'alter_add_next_to_label' : 'alter_add_into_label'), !nextTo)}
      {kind === 'part' && text('name', 'alter-add-name', t('alter_add_name_placeholder'))}
      {kind === 'param' && text('name', 'alter-add-name', t('alter_add_param_id_label'))}
      {kind === 'prop' && text('name', 'alter-add-name', t('mdv_prop_name'))}
      {kind === 'prop' && text('value', 'alter-add-value', t('mdv_prop_value'))}
      {kind === 'prop' && text('ns', 'alter-add-ns', t('mdv_prop_ns'), true)}
      {kind === 'link' && text('href', 'alter-add-href', t('md_link_href_label'))}
      {kind === 'link' && text('rel', 'alter-add-rel', t('alter_add_rel_label'), true)}
      {kind !== 'prop' && text('title', 'alter-add-title', t(`alter_add_title_${kind}`), kind !== 'title')}
      {kind === 'part' && (
        <Field label={t('alter_add_prose_aria')} optional wide>
          <textarea data-testid="alter-add-prose" value={fields.prose} onChange={(e) => setFields((f) => ({ ...f, prose: e.target.value }))} />
        </Field>
      )}
      <button type="button" data-testid="alter-add-submit" disabled={!alterAddOf(input)} onClick={add}>
        <Icon name="add" /> {t('alter_add_submit')}
      </button>
    </div>
  );
}

export function AlterForms({ controlId, update }: { controlId: string; update: Update }) {
  return (
    <div className="alter-forms">
      <RemoveForm controlId={controlId} update={update} />
      <AddForm controlId={controlId} update={update} />
    </div>
  );
}
