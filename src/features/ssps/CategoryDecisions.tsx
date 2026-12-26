// The SSP of the ISMS says which categories do not apply, and why; both can be changed here (ADR-0108 §2). Decision IDs: ADR-0108.
import { useMemo, useState } from 'react';
import { controlsOfDecisions } from '@/data/categoryCheck';
import { changeCategoryDecisions } from '@/data/categoryDecisionStore';
import { DecidedCategory } from '@/features/shared/categories/DecidedCategory';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import type { CategoryDecision } from '@/models/categoryDecisions';
import { isWithdrawn } from '@/models/controlDiff';
import { utcToday } from '@/models/day';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';

function ReasonForm({ decision, onSave, onCancel }: { decision: CategoryDecision; onSave: (reason: string) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [reason, setReason] = useState(decision.reason);
  useUnsavedChanges(reason, decision.reason);
  return (
    <>
      <Field label={t('categories_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="category-reason" />
      </Field>
      <DialogButtons disabled={!reason.trim()} label={t('common_save')} onConfirm={() => onSave(reason)} onCancel={onCancel} />
    </>
  );
}

function List({ sspUuid, decisions, onChanged }: { sspUuid: string; decisions: readonly CategoryDecision[]; onChanged: () => void }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [editing, setEditing] = useState<CategoryDecision>();
  const index = useCatalogIndex();
  const controls = useMemo(
    () => controlsOfDecisions(index ? [...new Set([...index.byControlId.values()].map((r) => r.control))].filter((c) => !isWithdrawn(c)) : [], decisions),
    [index, decisions],
  );
  const change = async (changes: Parameters<typeof changeCategoryDecisions>[1]) => {
    try {
      await changeCategoryDecisions(sspUuid, changes);
      setEditing(undefined);
      onChanged();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  };
  return (
    <section data-testid="ssp-category-decisions">
      <h3>{t('categories_heading', { count: decisions.length })}</h3>
      <p>
        <small>{t('categories_intro')}</small>
      </p>
      <ul>
        {decisions.map((d) => (
          <DecidedCategory key={d.uuid} category={{ ...d, controls: controls.get(d.uuid) ?? [] }}>
            <button type="button" onClick={() => setEditing(d)} aria-label={t('categories_edit_one', { category: d.title })}>
              {t('categories_edit')}
            </button>{' '}
            <button type="button" onClick={() => void change({ remove: [d.uuid] })} aria-label={t('categories_take_back_one', { category: d.title })}>
              {t('categories_take_back')}
            </button>
          </DecidedCategory>
        ))}
      </ul>
      <Modal open={editing !== undefined} onClose={() => setEditing(undefined)} title={editing && t('categories_edit_one', { category: editing.title })}>
        {editing && <ReasonForm decision={editing} onSave={(reason) => void change({ add: [{ ...editing, reason, day: utcToday() }] })} onCancel={() => setEditing(undefined)} />}
      </Modal>
    </section>
  );
}

/** Nothing for an SSP without decisions, which is every one but that of the ISMS. */
export function CategoryDecisions(props: Parameters<typeof List>[0]) {
  return props.decisions.length > 0 ? <List {...props} /> : null;
}
