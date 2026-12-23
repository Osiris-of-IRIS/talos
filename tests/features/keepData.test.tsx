/** What the user sees of it, beside the backup (ADR-0094). Decision IDs: ADR-0001, ADR-0094. Covers TEST-PERSIST-02. */
import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KeepData } from '@/features/assets/KeepData';
import { I18nProvider } from '@/shared/i18n';

function show(storage: unknown) {
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
  render(
    <I18nProvider language="en">
      <KeepData />
    </I18nProvider>,
  );
}
afterEach(() => Reflect.deleteProperty(navigator, 'storage'));

it('says that the data is kept, without a button', async () => {
  show({ persisted: async () => true, persist: vi.fn() });
  expect(await screen.findByTestId('keep-data')).toHaveTextContent('keeps your data');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('a click asks the browser, and says what it answered', async () => {
  let agrees = false;
  show({ persisted: async () => false, persist: async () => agrees });
  await userEvent.click(await screen.findByTestId('keep-data-ask'));
  expect(await screen.findByRole('alert')).toHaveTextContent('did not agree');
  agrees = true;
  await userEvent.click(screen.getByTestId('keep-data-ask'));
  expect(await screen.findByText(/keeps your data/)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
it('is silent where the browser cannot do it', async () => {
  show(undefined);
  await Promise.resolve();
  expect(screen.queryByTestId('keep-data')).not.toBeInTheDocument();
});
