// A parameter by name: its label, with the id on hover; without a label, its id — the parameter
// counterpart of <ControlRef> and <GroupHeading>. Decision IDs: ADR-0016, ADR-0051, ADR-0012.
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import type { Parameter } from '@/models/control';

export function ParamRef({ id, param }: { id: string; param?: Parameter }) {
  const { t } = useI18n();
  if (!param?.label?.trim()) return <code data-testid="param-ref">{id}</code>;
  const hover = t('control_ref_id', { id });
  return (
    <span className="param-ref" data-testid="param-ref" title={hover}>
      <MarkupView value={param.label} />
      <span className="sr-only">{` (${hover})`}</span>
    </span>
  );
}
