/**
 * "Apply to…" result toast: skip reasons are codes, localized at display time and naming the
 * control by its label (ADR-0037 amendment 2026-12-12, ADR-0016 §6, ADR-0012). Covers TEST-SGRP-03.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyToControl } from '@/features/ssps/ApplyToControl';
import { ToastProvider } from '@/shared/toast';
import { I18nProvider } from '@/shared/i18n';
import type { PropagationResult } from '@/features/ssps/propagateChange';

const result: PropagationResult = {
  updated: [],
  skipped: [
    { title: 'SSP A', reason: 'control-missing' },
    { title: 'SSP B', reason: 'component-not-wired' },
    { title: 'SSP C', reason: 'source-not-imported' },
    { title: 'SSP D', reason: 'already-has-component' },
  ],
};

async function applyAndReadToast(language: 'de' | 'en') {
  render(
    <I18nProvider language={language}>
      <ToastProvider>
        <ApplyToControl
          scopes={[{ kind: 'group', value: 'g1', label: 'Berlin' }]}
          controlLabel="ASST.1.1"
          onApply={async () => result}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  await userEvent.setup().click(screen.getByTestId('apply-to-scope-button'));
  await waitFor(() => expect(screen.getByTestId('toast')).toBeInTheDocument());
  return screen.getByTestId('toast').textContent ?? '';
}

describe('Apply-to skip reasons', () => {
  it('en: each reason localized, the control named by its label', async () => {
    const text = await applyAndReadToast('en');
    expect(text).toContain('SSP A (control ASST.1.1 not present)');
    expect(text).toContain('SSP B (component not wired to control ASST.1.1)');
    expect(text).toContain('SSP C (source component was not imported from a component-definition)');
    expect(text).toContain('SSP D (already has this component)');
  });

  it('de: German texts', async () => {
    const text = await applyAndReadToast('de');
    expect(text).toContain('SSP A (Anforderung ASST.1.1 nicht vorhanden)');
    expect(text).toContain('SSP B (Komponente nicht mit Anforderung ASST.1.1 verknüpft)');
  });
});
