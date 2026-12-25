// Ask a language model on this computer about the documents (ADR-0105). One button finds what runs; what a server lacks is said with the
// step that helps. Decision IDs: ADR-0105, ADR-0092.
import { useState } from 'react';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorDetail } from '@/shared/messages';
import { askModel, findServers, SERVERS, type FoundServer, type LocalServer, type Message } from './localModels';
import { runOperation } from './operations';
import { Shared } from './Shared';
import { useAutomation } from './store';

/** What to do about a server that runs and cannot be used. */
function Obstacle({ found: { server, state } }: { found: FoundServer }) {
  const { t } = useI18n();
  const { origin } = window.location;
  const setting = `OLLAMA_ORIGINS=${origin}`;
  return (
    <li data-testid="local-obstacle" data-server={server.id}>
      <Icon name="warning" />{' '}
      {state === 'ready' ? (
        t('auto_local_no_model', { server: server.name })
      ) : server.id === 'ollama' ? (
        <>
          {t('auto_local_forbidden_ollama')} <code>{setting}</code>
        </>
      ) : server.id === 'lmstudio' ? (
        t('auto_local_forbidden_lmstudio')
      ) : (
        t('auto_local_forbidden_other', { server: server.name, origin })
      )}
    </li>
  );
}

interface Chosen {
  server: LocalServer;
  model: string;
}

function Conversation({ server, model }: Chosen) {
  const { t } = useI18n();
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Message[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function ask() {
    setBusy(true);
    setStatus(t('auto_local_thinking'));
    try {
      const run = (name: string, args: unknown) => runOperation(name, args, `${server.name} ${model}`, useAutomation.getState().sharing);
      const { history: next } = await askModel({ server, model, question, history, run });
      setHistory(next);
      setQuestion('');
      setStatus('');
    } catch (error) {
      setStatus(t('auto_local_failed', { error: errorDetail(t, error) }));
    }
    setBusy(false);
  }
  return (
    <>
      <dl className="automation-talk" data-testid="automation-talk">
        {history
          .filter((m) => m.role !== 'tool' && m.content)
          .map((m, i) => (
            <div key={i}>
              <dt>{m.role === 'user' ? t('auto_local_you') : model}</dt>
              <dd>{m.content}</dd>
            </div>
          ))}
      </dl>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <Field label={t('auto_local_question')} wide>
          <textarea data-testid="automation-question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} />
        </Field>
        <button type="submit" data-testid="automation-ask" disabled={busy || !question.trim()}>
          {t('auto_local_ask')}
        </button>
      </form>
      <p role="status" data-testid="local-status">
        {status}
      </p>
    </>
  );
}

const keyOf = ({ server, model }: Chosen) => `${server.id}|${model}`;

export function LocalModelChat() {
  const { t } = useI18n();
  const [found, setFound] = useState<FoundServer[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [chosen, setChosen] = useState('');
  const choices = (found ?? []).flatMap(({ server, models }): Chosen[] => models.map((model) => ({ server, model })));
  const current = choices.find((c) => keyOf(c) === chosen) ?? choices[0];
  const obstacles = (found ?? []).filter((f) => f.state === 'forbidden' || (f.state === 'ready' && f.models.length === 0));
  async function find() {
    setSearching(true);
    setFound(await findServers());
    setSearching(false);
  }
  return (
    <section data-testid="local-models">
      <h2>{t('auto_local_heading')}</h2>
      <p>{t('auto_local_intro')}</p>
      <p>{t('auto_local_only_documents')}</p>
      <Shared />
      <p>{t('auto_local_servers', { servers: SERVERS.map((s) => s.name).join(', ') })}</p>
      <p>
        <button type="button" data-testid="local-find" disabled={searching} onClick={() => void find()}>
          {t('auto_local_find')}
        </button>{' '}
        <span role="status">{searching ? t('auto_local_searching') : found && choices.length + obstacles.length === 0 ? t('auto_local_none') : ''}</span>
      </p>
      {obstacles.length > 0 && (
        <ul className="icon-list">
          {obstacles.map((f) => (
            <Obstacle key={f.server.id} found={f} />
          ))}
        </ul>
      )}
      {current && (
        <>
          <Field label={t('auto_local_model')}>
            <select value={keyOf(current)} onChange={(e) => setChosen(e.target.value)} data-testid="local-model">
              {found!
                .filter((f) => f.models.length > 0)
                .map(({ server, models }) => (
                  <optgroup key={server.id} label={server.name}>
                    {models.map((model) => (
                      <option key={model} value={keyOf({ server, model })}>
                        {model}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </Field>
          {/* Another model begins anew: it did not say what stands there. */}
          <Conversation key={keyOf(current)} {...current} />
        </>
      )}
    </section>
  );
}
