// The models of the chat, connected in the settings (ADR-0116 §1, §3): one button finds what runs on this computer, and what a server lacks is said
// with the step that helps; a provider needs a key and the user's confirmation. Decision IDs: ADR-0116, ADR-0105.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePanelView } from '@/features/sidePanel/panelView';
import { openPanelOnNextPage } from '@/features/sidePanel/usePanel';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorDetail } from '@/shared/messages';
import { SERVERS, type FoundServer } from '../localModels';
import { Shared } from '../Shared';
import { useAutomation } from '../store';
import { CloudConsent } from './CloudConsent';
import { connectProvider, findLocalModels, PROVIDERS, type ProviderId } from './providers';
import { disconnect, isConfirmed, useChat } from './store';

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

function LocalModels() {
  const { t } = useI18n();
  const connected = useAutomation((s) => s.connected);
  const [found, setFound] = useState<FoundServer[] | null>(null);
  const [searching, setSearching] = useState(false);
  const obstacles = (found ?? []).filter((f) => f.state === 'forbidden' || (f.state === 'ready' && f.models.length === 0));
  const nothing = found?.every((f) => f.state === 'absent');
  async function find() {
    setSearching(true);
    setFound(await findLocalModels());
    setSearching(false);
  }
  return (
    <section data-testid="local-models">
      <h3>{t('auto_local_heading')}</h3>
      <p>{t('auto_local_intro')}</p>
      <p>{t('auto_local_servers', { servers: SERVERS.map((s) => s.name).join(', ') })}</p>
      <p>{t(connected ? 'chat_through_companion' : 'chat_without_companion')}</p>
      <p>
        <button type="button" data-testid="local-find" disabled={searching} onClick={() => void find()}>
          {t('auto_local_find')}
        </button>{' '}
        <span role="status">{searching ? t('auto_local_searching') : nothing ? t('auto_local_none') : ''}</span>
      </p>
      {obstacles.length > 0 && (
        <ul className="icon-list">
          {obstacles.map((f) => (
            <Obstacle key={f.server.id} found={f} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CloudModels() {
  const { t } = useI18n();
  const [id, setId] = useState<ProviderId>('anthropic');
  const [key, setKey] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const sources = useChat((s) => s.models);
  const connected = PROVIDERS.filter((p) => sources.some((m) => m.source === p.id));
  const { name, keys } = PROVIDERS.find((p) => p.id === id)!;
  async function connect() {
    setAsking(false);
    setBusy(true);
    setProblem('');
    try {
      await connectProvider(id, key.trim());
      setKey('');
    } catch (error) {
      setProblem(errorDetail(t, error));
    }
    setBusy(false);
  }
  return (
    <section data-testid="cloud-models">
      <h3>{t('chat_cloud_heading')}</h3>
      <p>{t('chat_cloud_intro')}</p>
      {connected.map((p) => (
        <p key={p.id} data-testid="chat-provider-connected">
          <Icon name="confirm" /> {t('chat_cloud_connected', { provider: p.name })}{' '}
          <button type="button" onClick={() => disconnect(p.id)}>
            {t('chat_cloud_disconnect', { provider: p.name })}
          </button>
        </p>
      ))}
      <form
        className="fields fields--bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (isConfirmed(id)) void connect();
          else setAsking(true);
        }}
      >
        <Field label={t('chat_cloud_provider')}>
          <select data-testid="chat-provider" value={id} onChange={(e) => setId(e.target.value as ProviderId)}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('chat_cloud_key')} hint={t('chat_cloud_key_hint')}>
          <input type="password" autoComplete="off" spellCheck={false} data-testid="chat-key" value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <button type="submit" data-testid="chat-provider-connect" disabled={busy || !key.trim()}>
          {t('chat_cloud_connect')}
        </button>
      </form>
      <p>
        <a href={keys} target="_blank" rel="noopener noreferrer">
          {t('chat_cloud_get_key', { provider: name })}
        </a>
      </p>
      {problem && (
        <p role="alert" data-testid="chat-provider-problem">
          <Icon name="warning" /> {problem}
        </p>
      )}
      {asking && <CloudConsent about={id} onYes={() => void connect()} onNo={() => setAsking(false)} />}
    </section>
  );
}

export function ChatConnection() {
  const { t } = useI18n();
  const count = useChat((s) => s.models.length);
  return (
    <section>
      <h2>{t('chat_heading')}</h2>
      <p>{t('chat_intro')}</p>
      <p>{t('auto_local_only_documents')}</p>
      <Shared />
      <div role="status">
        {count > 0 && (
          <p data-testid="chat-ready">
            <Icon name="confirm" /> {t(count === 1 ? 'chat_ready_one' : 'chat_ready', { count })}{' '}
            <Link to="/ssps" onClick={() => {
                usePanelView.setState({ chat: true });
                openPanelOnNextPage();
              }}>
              {t('chat_ready_link')}
            </Link>
          </p>
        )}
      </div>
      <LocalModels />
      <CloudModels />
    </section>
  );
}
