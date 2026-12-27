// What the management says: it approves until a day, or sends back. For risks of controls, the register, the method and the protection need.
// Decision IDs: ADR-0103, ADR-0114.
import { useState, type ReactNode } from 'react';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { PersonField } from '@/features/shared/PersonField';
import { useOnlyPersonWith, usePartyOf } from '@/features/poams/usePartyOf';
import { isRealDay, monthsBefore, utcToday } from '@/models/day';
import type { Party } from '@/models/oscalBase';
import { MANAGEMENT } from '@/models/signed';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';

export interface Approval {
  by: Party;
  until: string;
  note: string;
  href: string;
  day: string;
}

/** `ends`: it holds until a day somebody chooses. `needsReason`: an exception from the acceptance criteria. */
export function ApprovalForm({ children, ends, needsReason = false, onConfirm, onCancel }: { children: ReactNode; ends: boolean; needsReason?: boolean; onConfirm: (approval: Approval) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const day = utcToday();
  const [by, setBy] = useState(useOnlyPersonWith(MANAGEMENT));
  const [until, setUntil] = useState(monthsBefore(day, -12));
  const [note, setNote] = useState('');
  const [href, setHref] = useState('');
  return (
    <div data-testid="risk-approve-form">
      {children}
      <PersonField label={t('risks_approval_by')} role={MANAGEMENT} value={by} onChange={setBy} testId="approve-by" />
      {ends && (
        <Field label={t('risks_approval_until')} hint={t('risks_approval_until_hint')}>
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="approve-until" />
        </Field>
      )}
      <Field label={t('risks_approval_href')} hint={t('risks_no_login')} optional>
        <input type="url" value={href} onChange={(e) => setHref(e.target.value)} data-testid="approve-href" />
      </Field>
      <Field label={t(needsReason ? 'risks_exception_reason' : 'risks_approval_note')} optional={!needsReason}>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="approve-note" />
      </Field>
      <DialogButtons
        disabled={!by.trim() || (ends && (!isRealDay(until) || until <= day)) || (needsReason && !note.trim())}
        label={t('risks_approval_confirm')}
        onConfirm={() => onConfirm({ by: partyOf(by), until, note, href, day })}
        onCancel={onCancel}
      />
    </div>
  );
}

export function ReturnForm({ children, onConfirm, onCancel }: { children?: ReactNode; onConfirm: (answer: { by: Party; reason: string; day: string }) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const [by, setBy] = useState(useOnlyPersonWith(MANAGEMENT));
  const [reason, setReason] = useState('');
  return (
    <div data-testid="risk-return-form">
      {children}
      <PersonField label={t('risks_return_by')} role={MANAGEMENT} value={by} onChange={setBy} testId="return-by" />
      <Field label={t('risks_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="return-reason" />
      </Field>
      <DialogButtons disabled={!by.trim() || !reason.trim()} label={t('risks_return_title')} onConfirm={() => onConfirm({ by: partyOf(by), reason, day: utcToday() })} onCancel={onCancel} />
    </div>
  );
}

/** Closing with a text or a link as proof: measures that are done, or a risk that does not exist any more. */
export function ProofForm({ intro, label, onConfirm, onCancel }: { intro: string; label: string; onConfirm: (proof: { proof: string; href: string; day: string }) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [proof, setProof] = useState('');
  const [href, setHref] = useState('');
  return (
    <div data-testid="risk-proof-form">
      <p>{intro}</p>
      <Field label={t('action_close_proof')}>
        <textarea rows={3} value={proof} onChange={(e) => setProof(e.target.value)} data-testid="close-proof" />
      </Field>
      <Field label={t('action_close_link')}>
        <input type="url" value={href} onChange={(e) => setHref(e.target.value)} data-testid="close-link" />
      </Field>
      <DialogButtons disabled={!proof.trim() && !href.trim()} label={label} onConfirm={() => onConfirm({ proof, href, day: utcToday() })} onCancel={onCancel} />
    </div>
  );
}
