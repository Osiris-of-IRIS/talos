// The implementation status as a small label: symbol, word and colour. Decision IDs: ADR-0078, ADR-0010, ADR-0044.
import type { CSSProperties } from 'react';
import { isControlStatus } from '@/models/implementationStatus';
import { useI18n } from './i18n';
import { STATUS_LOOK } from './statusLook';
import './statusLabel.css';

/** `status`: as in the document. A document may use one OSCAL does not define: it is shown as it is written. */
export function StatusLabel({ status = 'unspecified' }: { status?: string }) {
  const { t } = useI18n();
  const look = isControlStatus(status) ? STATUS_LOOK[status] : null;
  return (
    <span className="status-label" data-testid="status-label" style={look ? ({ '--status-color': look.color } as CSSProperties) : undefined}>
      {look ? (
        <>
          <span aria-hidden="true">{look.symbol}</span> {t(look.labelKey)}
        </>
      ) : (
        status
      )}
    </span>
  );
}
