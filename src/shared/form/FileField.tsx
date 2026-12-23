// A file field in the language and look of the app, instead of the browser's: choose or drop a file. The page keeps the file.
// Decision IDs: ADR-0082, ADR-0012.
import { useId, useRef, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import './form.css';

interface Props {
  label: string;
  /** As for `<input type="file">`; a dropped file is checked against its endings. */
  accept: string;
  /** null: nothing chosen, or the page used it at once. */
  file: File | null;
  onFile: (file: File | null) => void;
  disabled?: boolean;
  dataTestId: string;
}

export function FileField({ label, accept, file, onFile, disabled = false, dataTestId }: Props) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const textId = useId();
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const endings = accept.split(',').filter((a) => a.startsWith('.'));

  const take = (next: File | null) => {
    if (next && endings.length > 0 && !endings.some((e) => next.name.toLowerCase().endsWith(e))) {
      setRefused(next.name);
      return;
    }
    setRefused(null);
    onFile(next);
  };
  return (
    <div className="field">
      <label htmlFor={inputId} className="field-label">
        {label}
      </label>
      <div
        className="file-field"
        data-over={over}
        data-testid={`${dataTestId}-drop`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          // Else the browser leaves the app and opens the file.
          e.preventDefault();
          setOver(false);
          if (!disabled) take(e.dataTransfer.files[0] ?? null);
        }}
      >
        <input
          ref={input}
          id={inputId}
          type="file"
          className="sr-only"
          accept={accept}
          disabled={disabled}
          aria-describedby={textId}
          data-testid={dataTestId}
          onChange={(e) => {
            const next = e.target.files?.[0];
            // The same file can be chosen again.
            e.target.value = '';
            if (next) take(next);
          }}
        />
        {/* The field itself has the keyboard; this is its face. */}
        <span className="file-field-button" aria-hidden="true" data-disabled={disabled} onClick={() => input.current?.click()}>
          <Icon name="file" /> {t('file_field_choose')}
        </span>
        <span id={textId} className="file-field-name">
          {file ? file.name : t('file_field_none')}
        </span>
        {file && <IconButton icon="close" label={t('file_field_remove', { file: file.name })} onClick={() => take(null)} />}
      </div>
      {refused && (
        <p role="alert" className="field-hint">
          {t('file_field_refused', { file: refused, endings: endings.join(', ') })}
        </p>
      )}
    </div>
  );
}
