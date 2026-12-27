// Whether the management approved something as a whole, and the way to record it (ADR-0114 §2). Decision IDs: ADR-0114, ADR-0103.
import { useState } from 'react';
import { approvalOf, approvalState, withApproval, type ApprovedContent } from '@/models/managementApproval';
import { utcToday } from '@/models/day';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { StoredArtifact } from '@/data/db';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { MarkupView } from '@/shared/MarkupView';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { ApprovalForm } from './DecisionForms';
import { Proof } from './Proof';
import { changeSsp } from './riskData';

interface Props {
  home: StoredArtifact<SystemSecurityPlan>;
  content: ApprovedContent;
  /** Of what is stored now. */
  digest: string;
  /** Written into the document with the approval, where the content is in none. */
  summary?: string;
  /** Why it cannot be approved yet. */
  blocked?: string;
  onChanged: () => void;
}

export function ManagementApproval({ home, content, digest, summary, blocked, onChanged }: Props) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const approval = approvalOf(home.artifact, content);
  const state = approvalState(approval, digest, utcToday());
  return (
    <section data-testid={`approval-${content}`} data-state={state}>
      <h2>{t(`approval_${content}_heading`)}</h2>
      <p>
        {state === 'valid' ? '✓' : <Icon name="warning" />} {t(`approval_state_${state}`)}
      </p>
      {approval && (
        <>
          <p>
            {t('approval_by', { person: approval.by, day: approval.day })} · <Proof href={approval.href} />
          </p>
          {approval.note && <MarkupView value={approval.note} multiline label={t('risks_approval_note')} />}
        </>
      )}
      <p>
        <button type="button" disabled={blocked !== undefined} aria-describedby={blocked ? `${content}-blocked` : undefined} onClick={() => setOpen(true)} data-testid={`approve-${content}`}>
          {t(state === 'valid' || state === 'missing' ? 'risks_approve_button' : 'approval_again')}
        </button>{' '}
        {blocked && <small id={`${content}-blocked`}>{blocked}</small>}
      </p>
      <Modal open={open} onClose={() => setOpen(false)} title={t('risks_approval_title')}>
        <ApprovalForm
          ends={false}
          onConfirm={({ by, day, note, href }) =>
            void changeSsp(home.uuid, (ssp) => withApproval(ssp, content, { by, day, href, note: [note.trim(), summary].filter(Boolean).join('\n\n'), digest }), `Approved by the management: ${content}`).then(
              () => {
                setOpen(false);
                onChanged();
              },
              (e: unknown) => showToast(errorMessage(t, e), 'error'),
            )
          }
          onCancel={() => setOpen(false)}
        >
          <p>{t(`approval_${content}_intro`)}</p>
        </ApprovalForm>
      </Modal>
    </section>
  );
}
