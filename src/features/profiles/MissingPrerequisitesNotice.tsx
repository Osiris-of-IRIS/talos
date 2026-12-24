// Says which controls a selection requires and lacks, or excludes though others require them, and who requires them. How to take them along is up to the page (`action`); it
// never stands in the way of saving. Decision IDs: ADR-0097 §11/§13, ADR-0016.
import type { ReactNode } from 'react';
import type { MissingPrerequisites } from '@/data/prerequisites';
import { ControlRef } from '@/features/shared/ControlRef';
import type { Control } from '@/models/control';
import { getControlHeadline } from '@/models/controlDisplay';
import { getReadableId } from '@/models/readableId';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import './missingPrerequisites.css';

interface Props {
  missing: MissingPrerequisites;
  action: ReactNode;
  /** The list is one of controls to leave out. */
  excluding?: boolean;
}

export function MissingPrerequisitesNotice({ missing: { addable, unavailable }, action, excluding = false }: Props) {
  const { t } = useI18n();
  const by = (controls: readonly Control[]) => (
    <small>· {t('prerequisites_required_by', { controls: controls.map(getReadableId).join(', ') })}</small>
  );
  const any = addable.length > 0 || unavailable.length > 0;
  return (
    // Always there, so that a screen reader says what comes in.
    <div role="status">
      {any && (
        <div className="prerequisites" data-testid="prerequisites">
          {addable.length > 0 && (
            <>
              <p><Icon name="tip" /> {t(excluding ? 'prerequisites_excluded' : 'prerequisites_missing', { count: addable.length })}</p>
              <ul>
                {addable.map(({ control, requiredBy }) => (
                  <li key={control.id} data-testid="prerequisite">{getControlHeadline(control)} {by(requiredBy)}</li>
                ))}
              </ul>
              {action}
            </>
          )}
          {unavailable.length > 0 && (
            <div data-testid="prerequisites-unavailable">
              <p><Icon name="warning" /> {t('prerequisites_unavailable', { count: unavailable.length })}</p>
              <ul>
                {unavailable.map(({ id, control, requiredBy }) => (
                  <li key={id}>{control ? getControlHeadline(control) : <ControlRef reference={id} />} {by(requiredBy)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
