// Inline control reference: the label, with the id on hover. Decision IDs: ADR-0016 §6, ADR-0021, ADR-0012.
import { useI18n } from '@/shared/i18n';
import { describeControlRef } from '@/models/controlDisplay';
import type { Control } from '@/models/control';

interface Props {
  /** the `control-id` as written in the document */
  reference: string;
  /** the control it resolves to, if any */
  control?: Control;
  /** false while no catalogs were available to look in — then an unresolved id is not called "not found" */
  lookedUp?: boolean;
  dataTestId?: string;
}

/**
 * Wherever a document shows a control by its `control-id` and not as a full `<ControlDisplay>`,
 * use this: it shows the control's label (else its id), puts the id — and the original reference,
 * when that was the `_{uuid}` alt-identifier form — in the native tooltip and in screen-reader text.
 */
export function ControlRef({ reference, control, lookedUp = true, dataTestId }: Props) {
  const { t } = useI18n();
  const ref = describeControlRef(reference, control);
  let hover: string;
  if (!ref.resolved && lookedUp) {
    hover = t('control_ref_not_found');
  } else {
    hover = t('control_ref_id', { id: ref.id });
    if (ref.reference.toLowerCase() !== ref.id.toLowerCase()) {
      hover += ` · ${t('control_ref_referenced_as', { reference: ref.reference })}`;
    }
  }
  return (
    <span
      className="control-ref"
      data-testid={dataTestId ?? 'control-ref'}
      data-resolved={ref.resolved ? 'true' : 'false'}
      title={hover}
    >
      {ref.text}
      <span className="sr-only">{` (${hover})`}</span>
    </span>
  );
}
