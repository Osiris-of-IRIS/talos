// Who belongs to a group: all SSPs with a search, saved with one button, as each changed SSP gets a new version. Decision IDs: ADR-0037 §3a.
import { useState } from 'react';
import { saveGroupMembers } from '@/data/sspGroupMembers';
import type { GroupMember } from '@/data/sspGroupTree';
import type { SspGroup } from '@/models/sspGroup';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';

export function GroupMembers({ group, members, onSaved }: { group: SspGroup; members: readonly GroupMember[]; onSaved: () => void }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [text, setText] = useState('');
  /** Only what differs from what is stored. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges([...chosen]);
  const wanted = text.trim().toLowerCase();
  const isIn = (m: GroupMember) => m.groupUuids.includes(group.uuid);

  function choose(member: GroupMember, belongs: boolean) {
    const next = new Map(chosen);
    if (belongs === isIn(member)) next.delete(member.uuid);
    else next.set(member.uuid, belongs);
    setChosen(next);
  }
  async function save() {
    setSaving(true);
    try {
      const count = await saveGroupMembers(group.uuid, chosen);
      logger.info('Members of an SSP group changed', ['ADR-0037'], { event: 'ssp_group_members', component: 'SspGroupsPage', count });
      setChosen(new Map());
      saved();
    } catch (error) {
      showToast(errorMessage(t, error), 'error');
    }
    onSaved(); // also after a failure: some may be written
    setSaving(false);
  }

  return (
    <fieldset className="ssp-group-members" data-testid="ssp-group-members" disabled={saving}>
      <legend>{t('ssp_groups_members')}</legend>
      {members.length === 0 ? (
        <p>{t('auto_sharing_no_ssp')}</p>
      ) : (
        <>
          <Field label={t('common_search')}>
            <input type="search" value={text} data-testid="ssp-group-members-search" onChange={(e) => setText(e.target.value)} />
          </Field>
          <ul>
            {members
              .filter((m) => m.title.toLowerCase().includes(wanted))
              .map((m) => (
                <li key={m.uuid} className="skip-offscreen">
                  <label>
                    <input type="checkbox" checked={chosen.get(m.uuid) ?? isIn(m)} onChange={(e) => choose(m, e.target.checked)} /> {m.title}
                  </label>
                </li>
              ))}
          </ul>
          <p>
            <button type="button" data-testid="ssp-group-members-save" disabled={chosen.size === 0} onClick={() => void save()}>
              {t('common_save')}
            </button>{' '}
            <small role="status" data-testid="ssp-group-members-change">
              {chosen.size > 0 && t(`ssp_groups_members_change${chosen.size === 1 ? '_one' : ''}`, { count: chosen.size })}
            </small>
          </p>
        </>
      )}
    </fieldset>
  );
}
