// The way from an assessment plan to an audit by Claude Code or Codex (ADR-0104): what is missing for it, what to watch, and what to enter
// there. TALOS starts nothing itself. Decision IDs: ADR-0104, ADR-0105, ADR-0092.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Modal } from '@/shared/Modal';
import { auditPrompt, claudeCommand } from './auditPrompt';
import { useChat } from './chat/store';
import { isOutdated, useAutomation } from './store';

/** Ollama sets the client up for the model one chooses; the companion stays connected. */
const LOCAL_COMMANDS = ['ollama launch claude', 'ollama launch codex'];
const LM_STUDIO_COMMAND = 'codex --oss --local-provider lmstudio';

function Instructions({ plan, ssp }: { plan: string; ssp: string | undefined }) {
  const { t } = useI18n();
  const { connected, companion, sharing } = useAutomation();
  const programs = useChat((s) => s.confirmed.has('programs'));
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const shared = sharing.all || (ssp !== undefined && sharing.ssps.includes(ssp));
  const prompt = auditPrompt(plan);
  // Without a secure context a browser has no clipboard.
  const copy = () => Promise.resolve(navigator.clipboard?.writeText(prompt) ?? Promise.reject(new Error('No clipboard'))).then(() => setCopied('yes'), () => setCopied('no'));
  return (
    <div data-testid="audit-instructions">
      <p>{t('audit_intro')}</p>
      {!connected && (
        <p role="note" data-testid="audit-not-connected">
          <Icon name="warning" /> {t('audit_not_connected')} <Link to="/settings?tab=automation&section=connect">{t('auto_tab_connect')}</Link>
        </p>
      )}
      {connected && companion && isOutdated(companion) && (
        <p role="note" data-testid="audit-outdated">
          <Icon name="warning" /> {t('audit_outdated', { version: companion.version })} <Link to="/settings?tab=automation&section=connect">{t('auto_tab_connect')}</Link>
        </p>
      )}
      {connected && !programs && (
        <p role="note" data-testid="audit-no-programs">
          <Icon name="warning" /> {t('audit_no_programs')} <Link to="/settings?tab=automation&section=connect">{t('auto_tab_connect')}</Link>
        </p>
      )}
      {!shared && (
        <p role="note" data-testid="audit-not-shared">
          <Icon name="warning" /> {t('audit_not_shared')} <Link to="/settings?tab=automation&section=sharing">{t('auto_shared_change')}</Link>
        </p>
      )}
      <p>
        <Icon name="warning" /> {t('audit_read_only')}
      </p>
      <p>{t('audit_cloud', { warning: t('auto_cloud_warning') })}</p>
      <p>
        {t('audit_claude')}
        <br />
        <code data-testid="audit-command">{claudeCommand(plan)}</code>
      </p>
      <p>{t('audit_text')}</p>
      <Field label={t('audit_text_label')} wide>
        <textarea readOnly rows={8} value={prompt} data-testid="audit-prompt" />
      </Field>
      <p>
        <button type="button" onClick={() => void copy()} data-testid="audit-copy">
          {t('audit_copy')}
        </button>{' '}
        {copied && <span role="status">{t(copied === 'yes' ? 'audit_copied' : 'audit_copy_failed')}</span>}
      </p>
      <details data-testid="audit-local">
        <summary>{t('audit_local')}</summary>
        <p>{t('audit_local_intro')}</p>
        <pre>
          <code>{LOCAL_COMMANDS.join('\n')}</code>
        </pre>
        <p>{t('audit_local_then')}</p>
        <p>{t('audit_local_context')}</p>
        <p>{t('audit_local_other', { command: LM_STUDIO_COMMAND })}</p>
      </details>
    </div>
  );
}

export function AutomatedAudit({ open, onClose, ...about }: { plan: string; ssp: string | undefined; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('audit_heading')}>
      <Instructions {...about} />
    </Modal>
  );
}
