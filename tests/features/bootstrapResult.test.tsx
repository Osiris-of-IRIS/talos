/**
 * The result of a bootstrap run is a dialog (ADR-0106 §6). Decision IDs: ADR-0001, ADR-0053, ADR-0102, ADR-0106. Covers TEST-BOOTSTRAP-14.
 */
import { expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { BootstrapResult, type BootstrapRun } from '@/features/bootstrap/BootstrapResult';

const result = { created: 2, updated: 1, profilesCreated: 0, profilesUpdated: 0, groupsCreated: 0, keptControls: 0, keptResponsibilities: 0 } as BootstrapRun['result'];
const run = (more: Partial<BootstrapRun> = {}): BootstrapRun => ({ result, warnings: [], uncovered: [], covered: [], ...more });
const show = (of: BootstrapRun, onClose = vi.fn()) => ({ onClose, ...render(<MemoryRouter><BootstrapResult run={of} open onClose={onClose} /></MemoryRouter>) });

it('says what was made, and leads to the SSPs', async () => {
  const { onClose } = show(run());
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByTestId('bootstrap-result')).toHaveTextContent('2 SSP(s) created, 1 SSP(s) updated.');
  expect(within(dialog).getByRole('link', { name: 'View SSPs' })).toHaveAttribute('href', '/ssps');
  expect(within(dialog).queryByTestId('bootstrap-warnings')).not.toBeInTheDocument();
  await userEvent.click(within(dialog).getByTestId('bootstrap-result-close'));
  expect(onClose).toHaveBeenCalledOnce();
});

it('has warnings and categories without assets in it, with the number of warnings', async () => {
  show(run({ warnings: [{ code: 'bootstrap-responsibility-nowhere', params: { controls: 'GEB.1.1.2' } }], uncovered: [{ uuid: 'dfd8e05b-a028-4403-9776-255b968cc4a6', title: 'Standorte', ancestors: [], controls: [] }] }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByTestId('bootstrap-warnings')).toHaveTextContent(/Warnings \(1\).*GEB\.1\.1\.2/);
  expect(await within(dialog).findByTestId('bootstrap-uncovered')).toHaveTextContent('Standorte');
});

it('does not look like a success when nothing was made', () => {
  show(run({ result: { ...result, created: 0, updated: 0 } }));
  expect(screen.getByTestId('bootstrap-result').querySelector('.icon')).toHaveAttribute('data-icon', 'warning');
});
