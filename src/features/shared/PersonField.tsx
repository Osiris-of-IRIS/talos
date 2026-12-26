// Who decided or wrote something: a name, with the people of the workspace as suggestions, those with the role first.
// Decision IDs: ADR-0100, ADR-0101, ADR-0103, ADR-0109.
import { useId } from 'react';
import { usePeople } from '@/data/peopleStore';
import { Field } from '@/shared/form/Field';

export function PersonField({ label, role = '', hint, value, onChange, testId, optional }: { label: string; role?: string; hint?: string; value: string; onChange: (name: string) => void; testId: string; optional?: boolean }) {
  const { people } = usePeople();
  const listId = useId();
  const has = (roleIds: string[]) => Number(roleIds.includes(role));
  return (
    <>
      <Field label={label} hint={hint} optional={optional}>
        <input list={listId} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
      </Field>
      <datalist id={listId}>
        {[...people].sort((a, b) => has(b.roleIds) - has(a.roleIds)).map((p) => (
          <option key={p.uuid} value={p.name} />
        ))}
      </datalist>
    </>
  );
}
