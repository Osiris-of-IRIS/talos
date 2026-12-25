// For the person who got the file (ADR-0100 §3): see what one is responsible for, and answer. Nothing is stored in this browser; the
// answer is a file to send back. What the file says is shown as plain text. Decision IDs: ADR-0100, ADR-0096.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadTextFile, readFileAsText } from '@/data/fileIo';
import { IMPLEMENTATION_STATUS_VALUES } from '@/models/implementationStatus';
import { isEmail } from '@/models/people';
import { Field } from '@/shared/form/Field';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorDetail } from '@/shared/messages';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { answerOf, DECISIONS, readExchange, type Answer, type Exchange, type ExchangeItem } from './exchange';
import './responsibilities.css';

const isReady = (a: Answer) => a.decision !== 'other' || (Boolean(a.other?.name.trim()) && (!a.other?.email || isEmail(a.other.email)));

function Item({ item, answer, onAnswer }: { item: ExchangeItem; answer: Answer | undefined; onAnswer: (a: Answer) => void }) {
  const { t } = useI18n();
  const change = (patch: Partial<Answer>) => onAnswer({ ...answer!, ...patch });
  const other = answer?.other ?? { name: '' };
  return (
    <section className="collapsible-section form-box" data-testid="answer-item">
      <h3>{item.title}</h3>
      <p>
        <small>
          {item.document.title} · {item.role}
          {item.due && <> · {t('resp_due', { date: item.due })}</>}
        </small>
      </p>
      {item.requires && <p className="automation-text">{item.requires}</p>}
      <fieldset>
        <legend>{t('answer_question')}</legend>
        {DECISIONS.map((decision) => (
          <label key={decision}>
            <input type="radio" name={item.id} data-testid={`answer-${decision}`} checked={answer?.decision === decision} onChange={() => onAnswer({ ...(answer?.note ? { note: answer.note } : {}), decision })} /> {t(`answer_${decision}`)}
          </label>
        ))}
      </fieldset>
      {answer?.decision === 'other' && (
        <div className="fields">
          <Field label={t('people_col_name')}>
            <input data-testid="answer-other-name" value={other.name} onChange={(e) => change({ other: { ...other, name: e.target.value } })} />
          </Field>
          <Field label={t('common_email')} optional>
            <input type="email" data-testid="answer-other-email" value={other.email ?? ''} onChange={(e) => change({ other: { name: other.name, ...(e.target.value ? { email: e.target.value } : {}) } })} />
          </Field>
        </div>
      )}
      {answer?.decision === 'confirm' && item.component && (
        <>
          <Field label={t('answer_status')} hint={t('answer_status_hint')}>
            <select data-testid="answer-status" value={answer.status ?? item.status ?? ''} onChange={(e) => change({ status: e.target.value || undefined })}>
              {!item.status && <option value="">{t('bc_status_placeholder')}</option>}
              {IMPLEMENTATION_STATUS_VALUES.map((s) => (
                <option key={s} value={s}>
                  {t(`implementation_status_${s}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('answer_description')} wide>
            <textarea data-testid="answer-description" rows={4} value={answer.description ?? item.description ?? ''} onChange={(e) => change({ description: e.target.value })} />
          </Field>
        </>
      )}
      {answer && (
        <Field label={t('answer_note')} optional wide>
          <textarea data-testid="answer-note" rows={2} value={answer.note ?? ''} onChange={(e) => change({ note: e.target.value || undefined })} />
        </Field>
      )}
    </section>
  );
}

export function AnswerPage() {
  const { t } = useI18n();
  const [request, setRequest] = useState<Exchange | null>(null);
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(new Map());
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const saved = useUnsavedChanges(request && [...answers]);

  async function onFile(file: File | null) {
    if (!file) return;
    setError(null);
    setDone(false);
    try {
      const read = readExchange(await readFileAsText(file));
      setRequest(read);
      setAnswers(new Map(read.items.flatMap((i) => (i.answer ? [[i.id, i.answer] as const] : []))));
    } catch (e) {
      setRequest(null);
      setError(e);
    }
  }
  const set = (id: string, answer: Answer) => {
    setDone(false);
    setAnswers((before) => new Map(before).set(id, answer));
  };
  function save() {
    downloadTextFile(JSON.stringify(answerOf(request!, answers), null, 2), `talos-${t('answer_file_name')}.json`);
    saved();
    setDone(true);
  }
  const open = request ? request.items.filter((i) => !answers.has(i.id)) : [];
  const ready = answers.size > 0 && [...answers.values()].every(isReady);
  return (
    <main data-testid="answer-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="role" /> {t('answer_page_heading')}
      </h1>
      <p>{t('answer_page_intro')}</p>
      <FileField label={t('answer_page_file')} accept=".json,application/json" file={null} onFile={(f) => void onFile(f)} dataTestId="answer-request" />
      {error !== null && (
        <p role="alert" data-testid="answer-error">
          <Icon name="warning" /> {errorDetail(t, error)}
        </p>
      )}
      {request && (
        <>
          <h2>{t('answer_for', { name: request.person.name, count: request.items.length })}</h2>
          {open.length > 0 && (
            <button type="button" data-testid="answer-confirm-all" onClick={() => setAnswers((before) => new Map([...before, ...open.map((i) => [i.id, { decision: 'confirm' }] as const)]))}>
              <Icon name="confirm" /> {t('answer_confirm_all', { count: open.length })}
            </button>
          )}
          {request.items.map((item) => (
            <Item key={item.id} item={item} answer={answers.get(item.id)} onAnswer={(a) => set(item.id, a)} />
          ))}
          <button type="button" data-testid="answer-save" disabled={!ready} onClick={save}>
            <Icon name="download" /> {t('answer_save', { count: answers.size })}
          </button>
          {done && (
            <p role="status" data-testid="answer-done">
              <Icon name="confirm" /> {t('answer_done')}
            </p>
          )}
        </>
      )}
    </main>
  );
}
