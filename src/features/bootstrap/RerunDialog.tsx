// Asks before a run touches SSPs an earlier run made: update, recreate or cancel (ADR-0053 §3, §3a). Decision IDs: ADR-0053.
import { useId } from 'react';
import { useI18n } from '@/shared/i18n';
import { Modal } from '@/shared/Modal';
import type { ApplyMode, ExistingSsps } from './applyPlans';

/** Baseline changes the question names one by one. */
const SHOWN = 3;

export function RerunDialog({ question, onAnswer }: { question: ExistingSsps | null; onAnswer: (mode: ApplyMode | null) => void }) {
  const { t } = useI18n();
  const hints = useId();
  return (
    <Modal
      open={question !== null}
      onClose={() => onAnswer(null)}
      title={t('bootstrap_rerun_dialog_title')}
    >
      <div data-testid="bootstrap-rerun-dialog">
        <p>{t('bootstrap_rerun_dialog_intro', { count: String(question?.existing ?? 0) })}</p>
        {question && question.otherBaseline.length > 0 && (
          <div role="note" data-testid="bootstrap-rerun-baselines">
            <p>
              <strong>{t('bootstrap_rerun_baseline', { count: question.otherBaseline.length })}</strong> {t('bootstrap_rerun_baseline_effect')}
            </p>
            <ul>
              {question.otherBaseline.slice(0, SHOWN).map((c, i) => (
                <li key={i}>{t('bootstrap_rerun_baseline_item', c)}</li>
              ))}
              {question.otherBaseline.length > SHOWN && <li>{t('bootstrap_rerun_baseline_more', { count: question.otherBaseline.length - SHOWN })}</li>}
            </ul>
          </div>
        )}
        <p>
          <button
            type="button"
            onClick={() => onAnswer('update')}
            data-testid="bootstrap-rerun-update"
            aria-describedby={`${hints}-update`}
          >
            {t('bootstrap_rerun_update')}
          </button>{' '}
          <small id={`${hints}-update`}>{t('bootstrap_rerun_update_hint')}</small>
        </p>
        <p>
          <button
            type="button"
            onClick={() => onAnswer('recreate')}
            data-testid="bootstrap-rerun-recreate"
            aria-describedby={`${hints}-recreate`}
          >
            {t('bootstrap_rerun_recreate')}
          </button>{' '}
          <small id={`${hints}-recreate`}>{t('bootstrap_rerun_recreate_hint')}</small>
        </p>
        <p>
          <button
            type="button"
            onClick={() => onAnswer(null)}
            data-testid="bootstrap-rerun-cancel"
          >
            {t('common_cancel')}
          </button>
        </p>
      </div>
    </Modal>
  );
}
