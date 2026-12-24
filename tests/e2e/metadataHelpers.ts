import type { Page } from '@playwright/test';

/** Add a person as creator in the metadata editor (ADR-0019); assistants require one (ADR-0086). */
export async function assignCreator(page: Page): Promise<void> {
  await page.getByTestId('md-party-name').fill('Jane');
  await page.getByTestId('md-party-email').fill('jane@example.com');
  await page.getByTestId('md-add-party').click();
  await page.getByTestId('md-rp-role').selectOption('creator');
  await page.getByTestId('md-rp-parties').getByLabel('Jane').check();
  await page.getByTestId('md-add-rp').click();
}
