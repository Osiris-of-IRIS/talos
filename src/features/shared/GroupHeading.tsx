// A catalog or profile group by name: its label (else its id) and title, with the id on hover — the
// group counterpart of <ControlRef>. Decision IDs: ADR-0016 §6, ADR-0012, ADR-0009.
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { getReadableId, type Identified } from '@/models/readableId';

export function GroupHeading({ group }: { group: Identified & { title: string } }) {
  const { t } = useI18n();
  const name = getReadableId(group);
  const hover = group.id ? t('control_ref_id', { id: group.id }) : undefined;
  return (
    <span>
      {name && (
        <>
          <code data-testid="group-ref" title={hover}>
            {name}
            {hover && <span className="sr-only">{` (${hover})`}</span>}
          </code>{' '}
        </>
      )}
      <MarkupView value={group.title} />
    </span>
  );
}
