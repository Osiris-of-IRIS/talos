// The ADR-0043 identity dialog (see useIdentityResolver.tsx), with the ADR-0055 update preview.
// Decision IDs: ADR-0043, ADR-0055, ADR-0012, ADR-0022.
import { useId } from 'react';
import { Modal } from '@/shared/Modal';
import { useI18n } from '@/shared/i18n';
import { UpdatePreview } from './UpdatePreview';
import type { IdentityChoice, IdentityPrompt, IdentityPromptDoc } from '@/data/identityImport';
import { Icon } from '@/shared/icon/Icon';

export function IdentityImportDialog({
  prompt,
  onChoose,
}: {
  prompt: IdentityPrompt;
  onChoose: (c: IdentityChoice) => void;
}) {
  const { t } = useI18n();
  const hints = useId();
  const unknown = t('identity_unknown');
  const v = (d: IdentityPromptDoc) => ({
    title: d.title,
    version: d.version || unknown,
    lastModified: d.lastModified || unknown,
  });
  const cancel = () => onChoose('cancel');

  if (prompt.kind === 'conflict') {
    return (
      <Modal open onClose={cancel} title={t('identity_dialog_conflict_title')}>
        <div data-testid="identity-dialog" data-kind="conflict">
          <p>{t('identity_dialog_conflict_intro', v(prompt.incoming))}</p>
          <ul data-testid="identity-dialog-matches">
            {prompt.matches.map((m) => (
              <li key={m.uuid}>{t('identity_dialog_document', v(m))}</li>
            ))}
          </ul>
          <p>
            <small>{t('identity_dialog_conflict_hint')}</small>
          </p>
          <p>
            <button
              type="button"
              onClick={() => onChoose('keep-both')}
              data-testid="identity-keep-both"
            >
              {t('identity_dialog_conflict_add')}
            </button>{' '}
            <button type="button" autoFocus onClick={cancel} data-testid="identity-cancel">
              {t('common_cancel')}
            </button>
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={cancel} title={t('identity_dialog_version_title')}>
      <div data-testid="identity-dialog" data-kind="other-version">
        <p>{t('identity_dialog_version_intro', { title: prompt.existing.title })}</p>
        <ul>
          <li data-testid="identity-dialog-existing">
            {t('identity_dialog_existing', v(prompt.existing))}
          </li>
          <li data-testid="identity-dialog-incoming">
            {t('identity_dialog_incoming', v(prompt.incoming))}
          </li>
        </ul>
        {prompt.incomingOlder && (
          <p role="alert" data-testid="identity-dialog-older">
            <Icon name="warning" /> {t('identity_dialog_older')}
          </p>
        )}
        {prompt.preview && <UpdatePreview preview={prompt.preview} />}
        <p>
          <button
            type="button"
            autoFocus
            onClick={() => onChoose('update')}
            data-testid="identity-update"
            aria-describedby={`${hints}-update`}
          >
            <strong>{t('identity_dialog_update')}</strong>
          </button>{' '}
          <small id={`${hints}-update`}>{t('identity_dialog_update_hint')}</small>
        </p>
        <p>
          <button
            type="button"
            onClick={() => onChoose('keep-both')}
            data-testid="identity-keep-both"
            aria-describedby={`${hints}-keep-both`}
          >
            {t('identity_dialog_keep_both')}
          </button>{' '}
          <small id={`${hints}-keep-both`}>{t('identity_dialog_keep_both_hint')}</small>
        </p>
        <p>
          <button type="button" onClick={cancel} data-testid="identity-cancel">
            {t('common_cancel')}
          </button>
        </p>
      </div>
    </Modal>
  );
}
