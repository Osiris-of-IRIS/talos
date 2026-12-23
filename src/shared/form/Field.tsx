// A form field: the label above, the control, a hint below (ADR-0082). `<div className="fields">` puts several side by side
// where there is room. Decision IDs: ADR-0082.
import { cloneElement, isValidElement, useId, useRef, type ReactElement, type ReactNode } from 'react';
import './form.css';

interface Props {
  label: ReactNode;
  hint?: ReactNode;
  /** Takes the whole row of a `fields` group. */
  wide?: boolean;
  /** For a control of several parts, such as the text editor. A <label> around it would press its first button; it has to
   * name its own parts. */
  composite?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, wide = false, composite = false, className, children }: Props) {
  const hintId = useId();
  const control = useRef<HTMLDivElement>(null);
  const described =
    hint && isValidElement(children)
      ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
          'aria-describedby': [(children as ReactElement<{ 'aria-describedby'?: string }>).props['aria-describedby'], hintId].filter(Boolean).join(' '),
        })
      : children;
  return (
    <div className={['field', wide && 'field--wide', className].filter(Boolean).join(' ')}>
      {composite ? (
        <>
          <span className="field-label" onClick={() => control.current?.querySelector<HTMLElement>('input, textarea')?.focus()}>
            {label}
          </span>
          <div ref={control}>{described}</div>
        </>
      ) : (
        <label>
          <span className="field-label">{label}</span>
          {described}
        </label>
      )}
      {hint && (
        <small id={hintId} className="field-hint">
          {hint}
        </small>
      )}
    </div>
  );
}
