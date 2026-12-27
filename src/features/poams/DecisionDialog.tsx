// Closing an action by hand asks for proof; accepting its risk for a person, a reason and an end (ADR-0101 §4, §5). A control that BSI
// says MUSS cannot be accepted; the risk of a SOLLTE goes to the management. Decision IDs: ADR-0101, ADR-0103, ADR-0100.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { acceptRisk, closeItem, whyNotAcceptable } from '@/data/poamDecisions';
import { MANAGEMENT, RISK_OWNER, type Decider } from '@/models/signed';
import type { PoamRow } from '@/data/poamRows';
import type { ACCEPTED, REQUESTED } from '@/data/poamState';
import { CLOSED } from '@/data/poamState';
import type { Control } from '@/models/control';
import { isRealDay, monthsBefore, utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { Modal } from '@/shared/Modal';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { PersonField } from '@/features/shared/PersonField';
import { usePartyOf } from './usePartyOf';

export type Decision = typeof ACCEPTED | typeof CLOSED | typeof REQUESTED;
export type DecisionChange = (poam: PlanOfActionAndMilestones) => PlanOfActionAndMilestones;

interface Props {
  decision: Decision;
  row: PoamRow;
  name: string;
  control: Control | undefined;
  /** The page where the management decides (ADR-0103). */
  risksPath?: string;
  onDecided: (change: DecisionChange) => void;
  onCancel: () => void;
}
type FormProps = Pick<Props, 'row' | 'onDecided' | 'onCancel'>;


function CloseForm({ row, onDecided, onCancel }: FormProps) {
  const { t } = useI18n();
  const [proof, setProof] = useState('');
  const [href, setHref] = useState('');
  return (
    <div data-testid="close-action">
      <p>{t('action_close_intro')}</p>
      <Field label={t('action_close_proof')}>
        <textarea rows={3} value={proof} onChange={(e) => setProof(e.target.value)} data-testid="close-proof" />
      </Field>
      <Field label={t('action_close_link')}>
        <input type="url" value={href} onChange={(e) => setHref(e.target.value)} data-testid="close-link" />
      </Field>
      <DialogButtons
        disabled={!proof.trim() && !href.trim()}
        label={t('action_close_confirm')}
        onConfirm={() => onDecided((poam) => closeItem(poam, row.key, { proof, href, day: utcToday() }))}
        onCancel={onCancel}
      />
    </div>
  );
}

function AcceptForm({ row, onDecided, onCancel }: FormProps) {
  const { t } = useI18n();
  const partyOf = usePartyOf();
  const today = utcToday();
  const [by, setBy] = useState(row.acceptance?.by ?? '');
  const [role, setRole] = useState<Decider>(RISK_OWNER);
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState(monthsBefore(today, -12));
  const accept = () => onDecided((poam) => acceptRisk(poam, row.key, { by: partyOf(by), role, reason, until, day: today }));
  return (
    <div data-testid="accept-risk">
      <p>{t('risk_accept_intro')}</p>
      {!row.namesControl && (
        <p role="note">
          <Icon name="warning" /> {t('risk_accept_no_control')}
        </p>
      )}
      <PersonField label={t('risk_accept_by')} role={role} value={by} onChange={setBy} testId="accept-by" />
      <Field label={t('risk_accept_role')}>
        <select value={role} onChange={(e) => setRole(e.target.value as Decider)} data-testid="accept-role">
          {[RISK_OWNER, MANAGEMENT].map((id) => (
            <option key={id} value={id}>
              {t(`role_${id}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('risk_accept_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="accept-reason" />
      </Field>
      <Field label={t('risk_accept_until')} hint={t('risk_accept_until_hint')}>
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="accept-until" />
      </Field>
      <DialogButtons disabled={!by.trim() || !reason.trim() || !isRealDay(until) || until <= today} label={t('risk_accept_confirm')} onConfirm={accept} onCancel={onCancel} />
    </div>
  );
}

const REFUSED = { must: 'risk_accept_must', management: 'risk_accept_management', 'unknown-control': 'risk_accept_unknown' } as const;

export function DecisionDialog({ decision, row, name, control, risksPath, onDecided, onCancel }: Props) {
  const { t } = useI18n();
  const refused = decision === CLOSED ? undefined : whyNotAcceptable(row.namesControl, control);
  return (
    <Modal open onClose={onCancel} title={t(decision === CLOSED ? 'action_close_title' : 'risk_accept_title', { control: name })}>
      {refused ? (
        <p role="alert" data-testid="accept-refused">
          <Icon name="warning" /> {t(REFUSED[refused])} {refused === 'unknown-control' && <Link to="/library">{t('risk_accept_load')}</Link>}
          {refused === 'management' && risksPath && (
            <>
              {t('risk_accept_management_save')} <Link to={risksPath}>{t('risks_heading')}</Link>
            </>
          )}
        </p>
      ) : decision === CLOSED ? (
        <CloseForm row={row} onDecided={onDecided} onCancel={onCancel} />
      ) : (
        <AcceptForm row={row} onDecided={onDecided} onCancel={onCancel} />
      )}
    </Modal>
  );
}
