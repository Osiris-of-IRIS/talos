// One risk of the register: rated by its owner, approved by the management, done, reviewed (ADR-0114 §5, §6). Every step is saved at once,
// into the POA&M as it is stored then. Decision IDs: ADR-0114, ADR-0096.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isException, type AnalysisInput } from '@/data/riskAnalysis';
import { approveRisk, closeRisk, measuresDone, returnRisk, saveRisk, submitRisk } from '@/data/riskRegister';
import { changePoam } from '@/features/poams/risks';
import { utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { forgetUnsavedChanges } from '@/shared/unsavedChanges';
import { AnalysisForm } from './AnalysisForm';
import { ApprovalForm, ProofForm, ReturnForm } from './DecisionForms';
import { Proof } from './Proof';
import { RiskFactsView } from './RiskFactsView';
import { loadRisk, type LoadedRisk } from './riskData';

type Dialog = 'approve' | 'return' | 'done' | 'close';

function Risk({ loaded: { risk, exists, changed, need, poam, method }, onChanged }: { loaded: LoadedRisk; onChanged: () => Promise<void> }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { key, step, facts, subject, approval, returned } = risk;
  const drafted = step === 'rate' || step === 'submit';
  const [editing, setEditing] = useState(false);
  // After a save the form starts with what is stored.
  const [saves, setSaves] = useState(0);
  const now = { ...(method ? { matrix: method.matrix } : {}), ...(need ? { need } : {}) };
  const close = () => setDialog(null);

  async function save(change: (p: PlanOfActionAndMilestones) => PlanOfActionAndMilestones, note: string) {
    try {
      await changePoam(poam.uuid, change, `${risk.number}: ${note}`);
      forgetUnsavedChanges();
      showToast(t('register_saved', { risk: risk.number }), 'success');
      close();
      setEditing(false);
      await onChanged();
      setSaves((n) => n + 1);
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }
  const button = (id: Dialog, label: string) => (
    <button type="button" onClick={() => setDialog(id)} data-testid={`risk-${id}`}>
      {t(label)}
    </button>
  );
  return (
    <>
      <h1>
        <Icon name="risk" /> {risk.number} {risk.title}
      </h1>
      {subject && (
        <p>
          {subject.kind === 'process' && exists ? <Link to={`/processes/${subject.id}`}>{t('register_subject_process', { name: subject.name })}</Link> : exists ? <Link to={`/assets?asset=${encodeURIComponent(subject.id)}`}>{t('register_subject_asset', { name: subject.name })}</Link> : t(`register_subject_${subject.kind}`, { name: subject.name })}
        </p>
      )}
      {!exists && (
        <p role="note" data-testid="risk-subject-gone">
          <Icon name="warning" /> {t('register_subject_gone')}
        </p>
      )}
      <p data-testid="risk-step" data-step={step}>
        <strong>{t(`register_step_${step}`)}</strong>
        {step === 'treat' && risk.due && <> · {t('risks_due', { day: risk.due })}</>}
      </p>
      {returned && <p role="note"><Icon name="warning" /> {t('risks_returned', { person: returned.by, reason: returned.reason })}</p>}
      {approval && (
        <p data-testid="risk-approval">
          {t('risks_approved_by', { person: approval.by, day: approval.until })} · <Proof href={approval.href} />
          {approval.note && <> · {approval.note}</>}
        </p>
      )}
      {step === 'review' && <p role="note"><Icon name="warning" /> {t('register_review_hint')}</p>}
      {changed.length > 0 && (
        <p role="note" data-testid="risk-need-changed">
          <Icon name="warning" /> {t('register_need_changed')}{' '}
          {changed.map(({ goal, before, now: after }) => `${t(`attribute_${goal}`)}: ${t(before ? `need_${before}` : 'process_need_open')} → ${t(after ? `need_${after}` : 'process_need_open')}`).join(', ')}. {t('register_need_check')}
        </p>
      )}
      {risk.samePerson && <p role="note"><Icon name="warning" /> {t('risks_same_person')}</p>}
      {drafted || editing ? (
        <AnalysisForm
          key={`${step} ${saves}`}
          start={{ title: risk.title, threats: facts.threats, known: facts, goals: facts.goals, measures: facts.measures, due: risk.due }}
          method={method}
          register={drafted ? { onSave: (input: AnalysisInput) => void save((p) => saveRisk(p, key, input, method?.matrix), 'analysis saved') } : {}}
          onSubmit={(input) => void save((p) => submitRisk(p, key, input, { day: utcToday(), ...now }), 'submitted to the management')}
          onCancel={() => (editing ? setEditing(false) : void navigate('/risks'))}
        />
      ) : (
        <>
          <RiskFactsView facts={facts} method={method} due={risk.due} />
          {risk.authorized && <p>✓ {t('register_authorized', { person: facts.by, day: risk.authorized })}</p>}
          {step !== 'closed' && (
            <p className="button-row">
              {step === 'decide' && <>{button('approve', 'risks_approve_button')} {button('return', 'risks_return_button')}</>}
              {step === 'treat' && button('done', 'register_done')}
              <button type="button" onClick={() => setEditing(true)} data-testid="risk-again">
                {t('register_again')}
              </button>
            </p>
          )}
        </>
      )}
      {step !== 'closed' && !editing && <p>{button('close', 'register_close')}</p>}
      <Modal open={dialog === 'approve'} onClose={close} title={t('risks_approval_title')}>
        <ApprovalForm ends needsReason={isException(facts, method?.acceptable)} onConfirm={(a) => void save((p) => approveRisk(p, key, { ...a, ...(method ? { acceptable: method.acceptable } : {}) }), 'approved by the management')} onCancel={close}>
          <p>{t('register_approve_intro')}</p>
        </ApprovalForm>
      </Modal>
      <Modal open={dialog === 'return'} onClose={close} title={t('risks_return_title')}>
        <ReturnForm onConfirm={(answer) => void save((p) => returnRisk(p, key, answer), 'sent back by the management')} onCancel={close} />
      </Modal>
      <Modal open={dialog === 'done'} onClose={close} title={t('register_done_title')}>
        <ProofForm intro={t('register_done_intro')} label={t('register_done_confirm')} onConfirm={(proof) => void save((p) => measuresDone(p, key, proof), 'measures implemented')} onCancel={close} />
      </Modal>
      <Modal open={dialog === 'close'} onClose={close} title={t('register_close_title')}>
        <ProofForm intro={t('register_close_intro')} label={t('register_close_title')} onConfirm={(proof) => void save((p) => closeRisk(p, key, proof), 'closed')} onCancel={close} />
      </Modal>
    </>
  );
}

export function RiskPage() {
  const { t } = useI18n();
  const { poam = '', key = '' } = useParams();
  const [loaded, setLoaded] = useState<LoadedRisk | null | undefined>(undefined);
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setLoaded(await loadRisk(poam, key));
    } catch (e) {
      setFailed(e);
    }
  }, [poam, key]);
  useEffect(() => void load(), [load]);
  return (
    <main data-testid="risk-page">
      <p>
        <Link to="/risks">← {t('register_heading')}</Link>
      </p>
      {failed !== null && <p role="alert">{errorMessage(t, failed)}</p>}
      {loaded === undefined && failed === null && <p aria-busy="true">{t('common_loading')}</p>}
      {loaded === null && <p data-testid="risk-gone">{t('register_gone')}</p>}
      {loaded && <Risk loaded={loaded} onChanged={load} />}
    </main>
  );
}
