// Comma-separated list input that keeps the typed text while focused (so a trailing ", " survives)
// and writes the parsed list on every change. When the value changes elsewhere while this input is
// not focused (e.g. the same set-parameter edited in a Modify-tab control row, ADR-0047 §6), the
// text follows it. Decision IDs: ADR-0047, ADR-0032.
import { useEffect, useRef, useState } from 'react';
import { parseCommaList } from '@/data/commaList';

interface Props {
  value: string[];
  onChange: (next: string[]) => void;
  ariaLabel: string;
  placeholder?: string;
  testId?: string;
}

export function CommaListInput({ value, onChange, ariaLabel, placeholder, testId }: Props) {
  const joined = value.join(', ');
  const [raw, setRaw] = useState(joined);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== ref.current) setRaw(joined);
  }, [joined]);

  return (
    <input
      ref={ref}
      aria-label={ariaLabel}
      placeholder={placeholder}
      data-testid={testId}
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value);
        onChange(parseCommaList(e.target.value));
      }}
      onBlur={() => setRaw(joined)}
    />
  );
}
