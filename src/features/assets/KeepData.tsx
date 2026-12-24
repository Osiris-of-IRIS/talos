// Whether the browser keeps the workspace when it needs space, beside the backup, and the way to ask it (ADR-0094).
// Decision IDs: ADR-0094.
import { useEffect, useState } from 'react';
import { askToKeep, isKept } from '@/data/persistence';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export function KeepData() {
  const { t } = useI18n();
  const [kept, setKept] = useState<boolean | null>(null);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    let active = true;
    void isKept().then((k) => active && setKept(k));
    return () => {
      active = false;
    };
  }, []);
  if (kept === null) return null;
  if (kept)
    return (
      <p data-testid="keep-data">
        <Icon name="confirm" /> {t('keep_data_yes')}
      </p>
    );
  return (
    <div data-testid="keep-data">
      <p>
        {t('keep_data_no')}{' '}
        <button
          type="button"
          data-testid="keep-data-ask"
          onClick={() =>
            void askToKeep().then((agreed) => {
              setKept(agreed);
              setRefused(!agreed);
            })
          }
        >
          {t('keep_data_ask')}
        </button>
      </p>
      {refused && (
        <p role="alert">
          <Icon name="warning" /> {t('keep_data_refused')}
        </p>
      )}
    </div>
  );
}
