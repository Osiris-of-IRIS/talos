// Generic modal dialog primitive. It takes the focus, keeps it and gives it back (ADR-0106 §8). Decision IDs: ADR-0022, ADR-0106.
// Plain overlay + role="dialog" (not the native <dialog>/showModal()) so behaviour is identical
// and testable across browsers and jsdom.
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '@/shared/icon/IconButton';
import { useI18n } from './i18n';
import './modal.css';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

export function Modal({ open, onClose, title, children }: ModalProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const panel = useRef<HTMLDivElement>(null);
  // While it draws for the first time: after that an `autoFocus` within has it already.
  const before = useRef<Element | null>(null);
  if (!open) before.current = null;
  else before.current ??= document.activeElement;
  useEffect(() => {
    if (!open) return;
    const from = before.current;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    return () => {
      if (from instanceof HTMLElement && from.isConnected && from !== document.body) from.focus();
    };
  }, [open]);

  /** Tab goes round within the dialog. */
  function keepFocus(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return;
    const all = [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => !el.closest('[hidden], details:not([open]) > :not(summary)'));
    const [first, last] = [all[0], all.at(-1)];
    const at = document.activeElement;
    const target = e.shiftKey ? (at === first || at === panel.current) && last : at === last && first;
    if (!target) return;
    e.preventDefault();
    target.focus();
  }

  if (!open) return null;

  // At the body: a header or a panel that floats would keep it below others.
  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        onKeyDown={keepFocus}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <IconButton icon="close" label={t('modal_close')} className="modal-close"
          data-testid="modal-close"
          onClick={onClose} />
        {title && <h3 className="modal-title">{title}</h3>}
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
