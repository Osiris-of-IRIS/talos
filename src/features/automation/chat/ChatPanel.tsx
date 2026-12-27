// The chat in the panel beside the page (ADR-0116 §1): one conversation for all pages. It says where a question goes and whether the model may read
// the open document. What a model writes is shown as plain text. Decision IDs: ADR-0116, ADR-0113, ADR-0092.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { subscribeWorkspace } from '@/data/db';
import type { PanelPage } from '@/features/sidePanel/panelPage';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { logger } from '@/shared/logger';
import { messageText } from '@/shared/messages';
import { refreshAutomation, setSharing, useAutomation } from '../store';
import { documentInSight } from '../visible';
import '../automation.css';
import { CloudConsent } from './CloudConsent';
import { recipientName, type ChatModel } from './conversation';
import { ask, chooseModel, isConfirmed, restart, stop, useChat, useCurrentModel } from './store';

type InSight = Awaited<ReturnType<typeof documentInSight>>;

/** Follows the page, what is shared, and changes of the workspace. */
function useDocumentInSight(page: PanelPage): InSight {
  const sharing = useAutomation((s) => s.sharing);
  const [seen, setSeen] = useState<{ of: string; is: InSight }>({ of: '', is: null });
  const [type, uuid] = page.kind === 'document' ? [page.type, page.uuid] : [null, ''];
  useEffect(() => {
    if (!type) return;
    let active = true;
    const read = () =>
      void documentInSight(type, uuid, sharing).then(
        (is) => active && setSeen({ of: uuid, is }),
        (error: unknown) => logger.warn('Open document could not be read', ['ADR-0116'], { component: 'chat', error: String(error) }),
      );
    const unsubscribe = subscribeWorkspace(read);
    read();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [type, uuid, sharing]);
  return type && seen.of === uuid ? seen.is : null;
}

function OpenDocumentLine({ document }: { document: NonNullable<InSight> }) {
  const { t } = useI18n();
  const { title, readable, ssp } = document;
  const share = () => {
    const now = useAutomation.getState().sharing;
    if (ssp) void setSharing({ ...now, ssps: [...now.ssps, ssp] });
  };
  return (
    <p data-testid="chat-document">
      <small>
        {readable ? t('chat_document', { title }) : t('chat_document_hidden')}{' '}
        {!readable && !ssp && <Link to="/settings?tab=automation&section=sharing">{t('auto_shared_change')}</Link>}
      </small>
      {!readable && ssp && (
        <button type="button" data-testid="chat-share" onClick={share}>
          {t('chat_share')}
        </button>
      )}
    </p>
  );
}

function ModelChoice({ models, current }: { models: readonly ChatModel[]; current: ChatModel | undefined }) {
  const { t } = useI18n();
  return (
    <>
      <Field label={t('auto_local_model')}>
        <select value={current?.key ?? ''} onChange={(e) => chooseModel(e.target.value)} data-testid="chat-model">
          {!current && <option value="">{t('chat_choose')}</option>}
          {[...new Set(models.map((m) => m.source))].map((source) => {
            const its = models.filter((m) => m.source === source);
            return (
              <optgroup key={source} label={its[0]!.sourceName}>
                {its.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </Field>
      {current && (
        <p data-testid="chat-where">
          <small>
            <Icon name={current.consent ? 'warning' : 'confirm'} /> {current.consent ? t('chat_where_cloud', { provider: recipientName(current.consent) }) : t('chat_where_local')}
          </small>
        </p>
      )}
    </>
  );
}

function ProposalsLink({ count }: { count: number }) {
  const { t } = useI18n();
  return (
    <Link to="/settings?tab=automation&section=proposals" data-testid="chat-proposed">
      {t(count === 1 ? 'chat_proposed_one' : 'chat_proposed', { count })}
    </Link>
  );
}

function Talk() {
  const { t } = useI18n();
  const turns = useChat((s) => s.turns);
  const busy = useChat((s) => s.busy);
  if (turns.length === 0) return null;
  return (
    <dl className="automation-talk" data-testid="automation-talk" aria-live="polite" aria-busy={busy}>
      {turns.map((turn, i) =>
        turn.role === 'model' && !turn.text && !turn.proposed && !turn.cutOff ? null : (
          <div key={i}>
            <dt>{turn.role === 'user' ? t('auto_local_you') : turn.name}</dt>
            <dd>
              {turn.text}
              {turn.cutOff && <small> {t('chat_cut_off')}</small>}
              {turn.proposed && (
                <>
                  {turn.text && <br />}
                  <ProposalsLink count={turn.proposed} />
                </>
              )}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

function Question({ model, page, inSight }: { model: ChatModel; page: PanelPage; inSight: InSight }) {
  const { t } = useI18n();
  const { busy, activity, problem, proposed, draft: question, usage, turns } = useChat();
  const [asking, setAsking] = useState(false);
  const document = page.kind === 'document' && inSight?.readable ? { type: page.type, uuid: page.uuid, title: inSight.title } : null;
  const send = () => {
    setAsking(false);
    void ask(question.trim(), document);
  };
  const submit = () => {
    if (busy || !question.trim()) return;
    if (model.consent && !isConfirmed(model.consent)) setAsking(true);
    else send();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    submit();
  };
  const tokens = usage.input + usage.output;
  return (
    <>
      <p role="status" data-testid="chat-status">
        {busy && t(activity ? `chat_activity_${activity}` : 'auto_local_thinking')}
      </p>
      {problem && (
        <p role="alert" data-testid="chat-problem">
          <Icon name="warning" /> {messageText(t, problem)}
        </p>
      )}
      {proposed > 0 && (
        <p role="note" data-testid="chat-left-proposals">
          <Icon name="warning" /> {t('chat_left_proposals')} <ProposalsLink count={proposed} />
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t('auto_local_question')} hint={t('chat_question_hint')} wide>
          <textarea data-testid="automation-question" rows={3} value={question} onChange={(e) => useChat.setState({ draft: e.target.value })} onKeyDown={onKeyDown} />
        </Field>
        <p>
          {busy ? (
            <button type="button" data-testid="chat-stop" onClick={stop}>
              {t('chat_stop')}
            </button>
          ) : (
            <button type="submit" data-testid="automation-ask" disabled={!question.trim()}>
              {t('auto_local_ask')}
            </button>
          )}{' '}
          {turns.length > 0 && (
            <button type="button" data-testid="chat-restart" onClick={restart}>
              {t('chat_restart')}
            </button>
          )}
        </p>
      </form>
      {tokens > 0 && (
        <p data-testid="chat-usage">
          <small>{t('chat_usage', { count: tokens })}</small>
        </p>
      )}
      {asking && model.consent && <CloudConsent about={model.consent} onYes={send} onNo={() => setAsking(false)} />}
    </>
  );
}

export function ChatPanel({ page }: { page: PanelPage }) {
  const { t } = useI18n();
  const models = useChat((s) => s.models);
  const model = useCurrentModel();
  const loaded = useAutomation((s) => s.loaded);
  const inSight = useDocumentInSight(page);
  useEffect(() => {
    if (!loaded) refreshAutomation().catch((error: unknown) => logger.warn('What is shared could not be read', ['ADR-0116'], { component: 'chat', error: String(error) }));
  }, [loaded]);
  return (
    <div data-testid="chat">
      {models.length > 0 && <ModelChoice models={models} current={model} />}
      {model && inSight && <OpenDocumentLine document={inSight} />}
      {models.length === 0 && (
        <p data-testid="chat-none">
          {t('chat_none')} <Link to="/settings?tab=automation&section=connect">{t('chat_none_link')}</Link>
        </p>
      )}
      <Talk />
      {model && <Question model={model} page={page} inSight={inSight} />}
    </div>
  );
}
