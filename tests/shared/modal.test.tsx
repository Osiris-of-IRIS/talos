/**
 * The modal takes the focus, keeps it and gives it back (ADR-0106 §8). Decision IDs: ADR-0001, ADR-0022, ADR-0106. Covers TEST-MODAL-01.
 */
import { useState } from 'react';
import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '@/shared/Modal';

function Page({ withInput = false }: { withInput?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, setCount] = useState(0);
  return (
    <>
      <button onClick={() => setOpen(true)}>open</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Question">
        {withInput && <input autoFocus aria-label="field" />}
        <button onClick={() => setCount((n) => n + 1)}>count</button>
        <button>last</button>
      </Modal>
    </>
  );
}

it('takes the focus, goes round with Tab, and gives it back on Escape', async () => {
  const user = userEvent.setup();
  render(<Page />);
  await user.click(screen.getByText('open'));
  const dialog = screen.getByRole('dialog', { name: 'Question' });
  expect(dialog).toHaveFocus();
  await user.tab({ shift: true });
  expect(screen.getByText('last')).toHaveFocus();
  await user.tab();
  expect(screen.getByTestId('modal-close')).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('open')).toHaveFocus();
});

it('leaves the focus where the content put it, also when the page draws again', async () => {
  const user = userEvent.setup();
  render(<Page withInput />);
  await user.click(screen.getByText('open'));
  expect(screen.getByLabelText('field')).toHaveFocus();
  await user.click(screen.getByText('count'));
  expect(screen.getByText('count')).toHaveFocus();
});
