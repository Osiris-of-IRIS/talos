// A form field: the label above, the control, a hint below (ADR-0082). `<div className="fields">` puts several side by side
// where there is room. Decision IDs: ADR-0082, ADR-0084, ADR-0086.
import { Children, cloneElement, isValidElement, useId, useRef, type ReactNode } from 'react';
import { OscalNote } from '../OscalNote';
import type { OscalNoteId } from '../oscalNotes';
import { useUserSettings } from '../useUserSettings';
import { OptionalMark } from './OptionalMark';
import './form.css';

type Described = { 'aria-describedby'?: string };

interface Props {
  label: ReactNode;
  hint?: ReactNode;
  /** What the field is in OSCAL, for those who want to know (ADR-0084). */
  oscal?: OscalNoteId;
  /** Say that the field may stay empty: for forms that require some fields (ADR-0086). */
  optional?: boolean;
  /** Takes the whole row of a `fields` group. */
  wide?: boolean;
  /** For a control of several parts, such as the text editor. A <label> around it would press its first button; it has to
   * name its own parts. */
  composite?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, oscal, optional = false, wide = false, composite = false, className, children }: Props) {
  const hintId = useId();
  const noteId = useId();
  const { expert } = useUserSettings();
  const descriptions = [hint && hintId, oscal && expert.showOscalDetails && noteId].filter(Boolean);
  const name = optional ? <>{label} <OptionalMark /></> : label;
  const control = useRef<HTMLDivElement>(null);
  // The control is the first child; what follows it, such as the name found for an id, is not described.
  const described = Children.map(children, (child, i) => {
    if (i > 0 || descriptions.length === 0 || !isValidElement<Described>(child)) return child;
    return cloneElement(child, { 'aria-describedby': [child.props['aria-describedby'], ...descriptions].filter(Boolean).join(' ') });
  });
  return (
    <div className={['field', wide && 'field--wide', className].filter(Boolean).join(' ')}>
      {composite ? (
        <>
          <span className="field-label" onClick={() => control.current?.querySelector<HTMLElement>('input, textarea')?.focus()}>
            {name}
          </span>
          <div ref={control}>{described}</div>
        </>
      ) : (
        <label>
          <span className="field-label">{name}</span>
          {described}
        </label>
      )}
      {hint && (
        <small id={hintId} className="field-hint">
          {hint}
        </small>
      )}
      {oscal && <OscalNote about={oscal} id={noteId} />}
    </div>
  );
}
