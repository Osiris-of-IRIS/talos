// Closing an action by hand asks for proof; accepting its risk for a person, a reason and an end (ADR-0101 §4, §5). A control that BSI
// says MUSS cannot be accepted. Decision IDs: ADR-0101, ADR-0100.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePeople } from '@/data/peopleStore';
import { acceptRisk, closeItem, whyNotAcceptable } from '@/data/poamDecisions';
import type { PoamRow } from '@/data/poamRows';
import { ACCEPTED, CLOSED } from '@/data/poamState';
import type { Control } from '@/models/control';
import { isRealDay, monthsBefore } from '@/models/day';
import { findPerson, personToParty } from '@/models/people';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { Modal } from '@/shared/Modal';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export type Decision = typeof ACCEPTED | typeof CLOSED;
export type DecisionChange = (poam: PlanOfActionAndMilestones) => PlanOfActionAndMilestones;

interface Props {
  decision: Decision;
  row: PoamRow;
  name: string;
  control: Control | undefined;
  onDecided: (change: DecisionChange) => void;
  onCancel: () => void;
}
type FormProps = Pick<Props, 'row' | 'onDecided' | 'onCancel'>;

const utcToday = () => new Date().toISOString().slice(0, 10);

function Buttons({ disabled, label, onConfirm, onCancel }: { disabled: boolean; label: string; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  return (
    <p>
      <button type="button" data-testid="decision-confirm" disabled={disabled} onClick={onConfirm}>
        {label}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        {t('common_cancel')}
      </button>
    </p>
  );
}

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
      <Buttons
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
  const directory = usePeople();
  const today = utcToday();
  const [by, setBy] = useState(row.acceptance?.by ?? '');
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState(monthsBefore(today, -12));
  const accept = () => {
    const known = findPerson(directory, by);
    const party = known ? personToParty(known) : { uuid: globalThis.crypto.randomUUID(), type: 'person' as const, name: by.trim() };
    onDecided((poam) => acceptRisk(poam, row.key, { by: party, reason, until, day: today }));
  };
  return (
    <div data-testid="accept-risk">
      <p>{t('risk_accept_intro')}</p>
      {!row.namesControl && (
        <p role="note">
          <Icon name="warning" /> {t('risk_accept_no_control')}
        </p>
      )}
      <Field label={t('risk_accept_by')}>
        <input list="risk-owners" value={by} onChange={(e) => setBy(e.target.value)} data-testid="accept-by" />
      </Field>
      <datalist id="risk-owners">
        {directory.people.map((p) => (
          <option key={p.uuid} value={p.name} />
        ))}
      </datalist>
      <Field label={t('risk_accept_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="accept-reason" />
      </Field>
      <Field label={t('risk_accept_until')} hint={t('risk_accept_until_hint')}>
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="accept-until" />
      </Field>
      <Buttons disabled={!by.trim() || !reason.trim() || !isRealDay(until) || until <= today} label={t('risk_accept_confirm')} onConfirm={accept} onCancel={onCancel} />
    </div>
  );
}

export function DecisionDialog({ decision, row, name, control, onDecided, onCancel }: Props) {
  const { t } = useI18n();
  const refused = decision === ACCEPTED ? whyNotAcceptable(row.namesControl, control) : undefined;
  return (
    <Modal open onClose={onCancel} title={t(decision === CLOSED ? 'action_close_title' : 'risk_accept_title', { control: name })}>
      {refused ? (
        <p role="alert" data-testid="accept-refused">
          <Icon name="warning" /> {t(refused === 'must' ? 'risk_accept_must' : 'risk_accept_unknown')}{' '}
          {refused === 'unknown-control' && <Link to="/library">{t('risk_accept_load')}</Link>}
        </p>
      ) : decision === CLOSED ? (
        <CloseForm row={row} onDecided={onDecided} onCancel={onCancel} />
      ) : (
        <AcceptForm row={row} onDecided={onDecided} onCancel={onCancel} />
      )}
    </Modal>
  );
}
