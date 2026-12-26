// A category that does not apply: why, since when, and the controls the reason stands for, as BSI asks for one per control (ADR-0108 §2). Decision IDs: ADR-0108.
import type { ReactNode } from 'react';
import type { DecidedCategory as Decided } from '@/data/categoryCheck';
import { useI18n } from '@/shared/i18n';
import { ControlTitles } from './ControlTitles';

export function DecidedCategory({ category: { title, reason, day, controls }, children }: { category: Decided; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <li>
      <span>
        <strong>{title}</strong>
        {day && <small> ({day})</small>}: {reason} {children}
      </span>
      {controls.length > 0 && (
        <details>
          <summary>{t(controls.length === 1 ? 'categories_reason_for_one' : 'categories_reason_for', { count: controls.length })}</summary>
          <ControlTitles controls={controls} />
        </details>
      )}
    </li>
  );
}
