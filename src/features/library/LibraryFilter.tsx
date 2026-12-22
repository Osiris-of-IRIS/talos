// One filter of the library page (ADR-0065 §1): a dropdown with its values as checkboxes, any selected one
// matches. The button says how many are selected. Closes on Escape and when the focus or a click goes
// elsewhere, so one is open at a time. Decision IDs: ADR-0065, ADR-0045, ADR-0012.
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/shared/i18n';

interface Props {
  /** `data-testid`: `library-<name>-filter`, its button `library-<name>-toggle`, clear `library-<name>-clear`. */
  name: string;
  label: string;
  values: readonly string[];
  labelOf?: (value: string) => string;
  selected: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}

export function LibraryFilter({ name, label, values, labelOf = (v) => v, selected, onChange }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  if (values.length === 0) return null;
  function toggle(value: string) {
    const next = new Set(selected);
    if (!next.delete(value)) next.add(value);
    onChange(next);
  }
  return (
    <div
      ref={root}
      className="library-filter"
      data-testid={`library-${name}-filter`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        data-testid={`library-${name}-toggle`}
        data-active={selected.size > 0}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        {selected.size > 0 && ` (${selected.size})`} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div id={panelId} role="group" aria-label={label} className="library-filter-panel">
          {values.map((v) => (
            <label key={v}>
              <input type="checkbox" value={v} checked={selected.has(v)} onChange={() => toggle(v)} /> {labelOf(v)}
            </label>
          ))}
          <button
            type="button"
            data-testid={`library-${name}-clear`}
            aria-disabled={selected.size === 0}
            onClick={() => onChange(new Set())}
          >
            {t('library_filter_clear')}
          </button>
        </div>
      )}
    </div>
  );
}
