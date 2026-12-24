// What programs may read: nothing at first, then the SSPs the user chooses, or everything (ADR-0092). Decision IDs: ADR-0092.
import { useId } from 'react';
import { FaqHint } from '@/features/faq/FaqHint';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { useI18n } from '@/shared/i18n';
import { setSharing, useAutomation } from './store';

export function SharingChoice() {
  const { t } = useI18n();
  const hint = useId();
  const ssps = useWorkspaceSsps();
  const sharing = useAutomation((s) => s.sharing);
  const toggle = (uuid: string, on: boolean) => {
    const now = useAutomation.getState().sharing;
    void setSharing({ ...now, ssps: on ? [...now.ssps, uuid] : now.ssps.filter((s) => s !== uuid) });
  };
  return (
    <>
      <p>{t('auto_sharing_intro')}</p>
      <p>
        <FaqHint about="ai-providers" />
      </p>
      <p>
        <label>
          <input type="radio" name="sharing" data-testid="sharing-some" checked={!sharing.all} onChange={() => void setSharing({ ...sharing, all: false })} /> {t('auto_sharing_some')}
        </label>
      </p>
      <fieldset disabled={sharing.all} aria-describedby={hint}>
        <legend>{t('auto_sharing_legend')}</legend>
        {ssps.length === 0 && <p>{t('auto_sharing_no_ssp')}</p>}
        {[...ssps]
          .sort((a, b) => a.artifact.metadata.title.localeCompare(b.artifact.metadata.title))
          .map(({ uuid, artifact }) => (
            <p key={uuid}>
              <label>
                <input type="checkbox" data-testid="sharing-ssp" checked={sharing.ssps.includes(uuid)} onChange={(e) => toggle(uuid, e.target.checked)} /> {artifact.metadata.title}
              </label>
            </p>
          ))}
        <p>
          <small id={hint}>{t('auto_sharing_belongs')}</small>
        </p>
      </fieldset>
      <p>
        <label>
          <input type="radio" name="sharing" data-testid="sharing-all" checked={sharing.all} onChange={() => void setSharing({ ...sharing, all: true })} /> {t('auto_sharing_all')}
        </label>
      </p>
    </>
  );
}
