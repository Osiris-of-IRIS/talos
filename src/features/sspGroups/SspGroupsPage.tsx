/**
 * SSP groups (T-512, ADR-0037): a tree of the user's own that "Apply to…" and the dashboard ring work with. Not an OSCAL artifact, so a page of
 * its own over `sspGroupRepository.ts`. Closed at first; a search opens the way to a hit; the form of a group appears on "Edit" (ADR-0106 §5).
 * Decision IDs: ADR-0037, ADR-0087, ADR-0106.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ancestorGroups, descendantChain, inTreeOrder } from '@/data/sspGroupHierarchy';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import { createSspGroup, deleteSspGroup, getAllSspGroups, updateSspGroup } from '@/data/sspGroupRepository';
import { filterGroupTree, groupTree, openable, type GroupMember, type GroupNode } from '@/data/sspGroupTree';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { SspGroup } from '@/models/sspGroup';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { GroupMembers } from './GroupMembers';
import '@/shared/skipOffscreen.css';
import './sspGroups.css';

const toggled = (set: ReadonlySet<string>, uuid: string) => {
  const next = new Set(set);
  if (!next.delete(uuid)) next.add(uuid);
  return next;
};

function ParentField({ value, options, onChange, testId }: { value: string; options: readonly SspGroup[]; onChange: (uuid: string) => void; testId: string }) {
  const { t } = useI18n();
  return (
    <Field label={t('ssp_groups_parent_label')}>
      <select data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('ssp_groups_parent_none')}</option>
        {options.map((g) => (
          <option key={g.uuid} value={g.uuid}>
            {g.title}
          </option>
        ))}
      </select>
    </Field>
  );
}

function GroupForm({ group, groups, onChange }: { group: SspGroup; groups: readonly SspGroup[]; onChange: (group: SspGroup) => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState(group.title);
  // A group can never become its own descendant's child (would create a cycle).
  const excluded = new Set(descendantChain(group.uuid, [...groups]));
  return (
    <div className="fields fields--bar">
      <Field label={t('ssp_groups_title_aria')}>
        <input
          autoFocus
          data-testid="ssp-group-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title.trim() !== group.title && onChange({ ...group, title: title.trim() })}
        />
      </Field>
      <ParentField testId="ssp-group-parent" value={group.parentGroupUuid ?? ''} options={groups.filter((g) => !excluded.has(g.uuid))} onChange={(uuid) => onChange({ ...group, title: title.trim() || group.title, parentGroupUuid: uuid || undefined })} />
    </div>
  );
}

interface TreeProps {
  nodes: readonly GroupNode[];
  groups: readonly SspGroup[];
  members: readonly GroupMember[];
  isOpen: (uuid: string) => boolean;
  toggle: (uuid: string) => void;
  editing: string | null;
  setEditing: (uuid: string | null) => void;
  onChange: (group: SspGroup) => void;
  onRemove: (group: SspGroup) => void;
  onMembers: () => void;
}

function Tree(props: TreeProps) {
  const { t } = useI18n();
  const { nodes, isOpen, toggle, editing, setEditing } = props;
  const base = useId();
  return nodes.map(({ group, children, ssps, total }) => {
    const { uuid, title } = group;
    const canOpen = children.length + ssps.length > 0;
    const open = canOpen && isOpen(uuid);
    const count = (key: string, n: number) => t(`ssp_groups_count_${key}${n === 1 ? '_one' : ''}`, { count: n });
    return (
      <li key={uuid} data-testid="ssp-group-row" data-title={title}>
        <div className="ssp-group-head">
          {canOpen ? (
            <button type="button" className="ssp-group-toggle" aria-expanded={open} aria-controls={open ? `${base}-${uuid}` : undefined} data-testid="ssp-group-toggle" onClick={() => toggle(uuid)}>
              <span aria-hidden="true">{open ? '▾' : '▸'}</span> {title}
            </button>
          ) : (
            <span className="ssp-group-toggle">{title}</span>
          )}
          <small data-testid="ssp-group-count">{[children.length > 0 && count('within', children.length), count('ssps', total)].filter(Boolean).join(' · ')}</small>
          <IconButton icon="edit" label={t('ssp_groups_edit_aria', { title })} aria-expanded={editing === uuid} data-testid="ssp-group-edit" onClick={() => setEditing(editing === uuid ? null : uuid)} />
          <IconButton icon="delete" label={t('ssp_groups_delete_aria', { title })} data-testid="ssp-group-delete" onClick={() => props.onRemove(group)} />
        </div>
        {editing === uuid && (
          <>
            <GroupForm group={group} groups={props.groups} onChange={props.onChange} />
            <GroupMembers group={group} members={props.members} onSaved={props.onMembers} />
          </>
        )}
        {open && (
          <ul id={`${base}-${uuid}`} className="ssp-group-content">
            <Tree {...props} nodes={children} />
            {ssps.map((s) => (
              <li key={s.uuid} className="ssp-group-ssp">
                <Icon name="ssp" />{' '}
                <Link to={`/ssps/${s.uuid}`} data-testid="ssp-group-ssp">
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  });
}

export function SspGroupsPage() {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const [groups, setGroups] = useState<SspGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [withoutSsps, setWithoutSsps] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** While one searches the hits decide; these are the groups the user turned the other way. */
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newParent, setNewParent] = useState('');
  const [written, setWritten] = useState(0);
  const records = useWorkspaceSsps(written);
  const members = useMemo(
    () =>
      records
        .map(({ uuid, artifact }) => ({ uuid, title: artifact.metadata.title, groupUuids: getSspGroupIds(artifact) }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [records],
  );
  const tree = useMemo(() => groupTree(groups, members), [groups, members]);
  const { nodes, open: hits } = useMemo(() => filterGroupTree(tree, { text, withoutSsps }), [tree, text, withoutSsps]);
  const searching = text.trim() !== '' || withoutSsps;
  const isOpen = (uuid: string) => (searching ? hits.has(uuid) !== turned.has(uuid) : opened.has(uuid));

  async function refresh() {
    const all = inTreeOrder(await getAllSspGroups());
    setGroups(all);
    setLoading(false);
    return all;
  }
  useEffect(() => {
    void refresh();
  }, []);

  /** What was just made or moved has to be seen. */
  const show = (uuid: string, all: readonly SspGroup[]) => setOpened((o) => new Set([...o, ...ancestorGroups(uuid, all)]));
  const search = (change: () => void) => {
    setTurned(new Set());
    change();
  };
  const setAll = (open: boolean) => {
    const all = openable(nodes);
    if (searching) setTurned(new Set(all.filter((uuid) => hits.has(uuid) !== open)));
    else setOpened(new Set(open ? all : []));
  };

  async function add() {
    const title = newTitle.trim();
    if (!title) return;
    const uuid = globalThis.crypto.randomUUID();
    await createSspGroup({ uuid, title, parentGroupUuid: newParent || undefined });
    setNewTitle('');
    setNewParent('');
    search(() => {
      setText('');
      setWithoutSsps(false);
    });
    show(uuid, await refresh());
  }
  async function change(group: SspGroup) {
    await updateSspGroup(group);
    show(group.uuid, await refresh());
  }
  async function remove(group: SspGroup) {
    if (!globalThis.confirm(t('ssp_groups_delete_confirm', { title: group.title }))) return;
    await deleteSspGroup(group.uuid);
    await refresh();
    heading.current?.focus(); // its button is gone
  }

  return (
    <main data-testid="ssp-groups-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1 ref={heading} tabIndex={-1}>
        <Icon name="group" /> {t('ssp_groups_heading')}
      </h1>
      <p>
        <small>{t('ssp_groups_intro')}</small>
      </p>

      <p>
        <button type="button" aria-expanded={adding} data-testid="ssp-groups-new" onClick={() => setAdding(!adding)}>
          <Icon name="add" /> {t('ssp_groups_add_heading')}
        </button>
      </p>
      {adding && (
        <form
          className="fields fields--bar"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Field label={t('ssp_groups_title_aria')}>
            <input autoFocus data-testid="ssp-group-new-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          </Field>
          <ParentField testId="ssp-group-new-parent" value={newParent} options={groups} onChange={setNewParent} />
          <button type="submit" data-testid="ssp-group-add" disabled={!newTitle.trim()}>
            {t('ssp_groups_add_button')}
          </button>
        </form>
      )}

      {loading ? (
        <p>{t('common_loading')}</p>
      ) : groups.length === 0 ? (
        <p data-testid="ssp-groups-empty">{t('ssp_groups_empty')}</p>
      ) : (
        <>
          <div className="fields fields--bar" role="search">
            <Field label={t('common_search')}>
              <input type="search" value={text} placeholder={t('ssp_groups_search_placeholder')} data-testid="ssp-groups-search" onChange={(e) => search(() => setText(e.target.value))} />
            </Field>
            <label className="ssp-groups-choice">
              <input type="checkbox" checked={withoutSsps} data-testid="ssp-groups-without" onChange={(e) => search(() => setWithoutSsps(e.target.checked))} /> {t('ssp_groups_without')}
            </label>
            <button type="button" data-testid="ssp-groups-open-all" onClick={() => setAll(true)}>
              {t('ssp_groups_open_all')}
            </button>
            <button type="button" data-testid="ssp-groups-close-all" onClick={() => setAll(false)}>
              {t('ssp_groups_close_all')}
            </button>
          </div>
          {nodes.length === 0 ? (
            <p className="tab-empty" role="status" data-testid="ssp-groups-no-match">
              <Icon name="empty" /> {t('ssp_groups_no_match')}
            </p>
          ) : (
            <ul className="ssp-groups" data-testid="ssp-groups-list">
              <Tree
                nodes={nodes}
                groups={groups}
                members={members}
                isOpen={isOpen}
                toggle={(uuid) => (searching ? setTurned(toggled(turned, uuid)) : setOpened(toggled(opened, uuid)))}
                editing={editing}
                setEditing={setEditing}
                onChange={(g) => void change(g)}
                onRemove={(g) => void remove(g)}
                onMembers={() => setWritten((n) => n + 1)}
              />
            </ul>
          )}
        </>
      )}
    </main>
  );
}
