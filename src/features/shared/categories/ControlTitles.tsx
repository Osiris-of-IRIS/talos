// The controls of a category by name. Decision IDs: ADR-0102, ADR-0108.
import type { Control } from '@/models/control';
import { getReadableHeadline } from '@/models/readableId';

export function ControlTitles({ controls }: { controls: readonly Control[] }) {
  return (
    <ul>
      {controls.map((control) => (
        <li key={control.id}>{getReadableHeadline(control)}</li>
      ))}
    </ul>
  );
}
