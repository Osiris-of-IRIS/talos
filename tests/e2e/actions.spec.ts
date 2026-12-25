/**
 * E2E: actions follow the audits (ADR-0101). A failed audit makes the POA&M; the risk is accepted with person, reason and end; a second
 * audit that passes closes the action from the page of the system's actions, in the same POA&M. No page scrolls sideways on a phone.
 * Decision IDs: ADR-0001, ADR-0101. Covers TEST-ACT-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

async function upload(page: Page, path: string, name: string, file: string) {
  await page.goto(`/#/${path}`);
  await page.getByTestId(`${name}-upload-input`).setInputFiles(data(file));
  await expect(page.getByTestId(`${name}-item`)).toHaveCount(1);
}

async function audit(page: Page, title: string, outcome: 'satisfied' | 'not-satisfied', evidence: string) {
  await page.goto('/#/assessment-plans/assistant');
  await page.getByTestId('ap-run-title').fill(title);
  await page.getByTestId('ap-scope-ssp-select').selectOption({ label: 'SSP on the tailored profile' });
  await expect(page.getByTestId('ap-preview-item')).toHaveAttribute('data-usable', 'true');
  await page.getByTestId('ap-generate').click();
  await page.getByTestId('ap-result').getByRole('link').click();
  await page.getByTestId('ap-record-results').click();
  const row = page.getByTestId('ar-row');
  await row.getByTestId('ar-outcome').selectOption(outcome);
  await row.getByTestId('ar-evidence').fill(evidence);
  await page.getByTestId('save-ar').click();
  await expect(page.getByTestId('ar-detail')).toBeVisible();
}

test('from a failed audit over an accepted risk to a closed action', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await upload(page, 'catalogs', 'catalog', 'catalog-minimal.json');
  await upload(page, 'profiles', 'profile', 'profile-tailored.json');
  await upload(page, 'ssps', 'ssp', 'ssp-on-tailored-profile.json');

  await audit(page, 'Audit one', 'not-satisfied', 'The inventory misses the new printers.');
  await page.getByTestId('ar-create-poam').click();
  const item = page.getByTestId('poam-row');
  await item.getByTestId('poam-status').selectOption('deviation-approved');
  const dialog = page.getByTestId('accept-risk');
  await dialog.getByTestId('accept-by').fill('Erika Mustermann');
  await dialog.getByTestId('accept-reason').fill('New inventory tool in summer');
  await dialog.getByTestId('decision-confirm').click();
  await expect(item.getByTestId('poam-acceptance')).toContainText('Erika Mustermann');
  await page.getByTestId('save-poam').click();
  await expect(page.getByTestId('poam-summary').first()).toContainText('0 open');
  await expect(page.getByTestId('poam-summary').first()).toContainText('1 accepted');

  await audit(page, 'Audit two', 'satisfied', 'All printers are listed.');
  await page.goto('/#/poams');
  await expect(page.getByTestId('actions-waiting')).toContainText('1 change(s)');
  await page.getByTestId('actions-waiting').getByRole('link').click();
  const change = page.getByTestId('action-change');
  await expect(change).toHaveAttribute('data-kind', 'close');
  await expect(change).toContainText('All printers are listed.');
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('actions-apply').click();
  await expect(page.getByTestId('poam-summary').first()).toContainText('1 closed');
  await page.goto('/#/poams');
  await expect(page.getByTestId('poam-item')).toHaveCount(1);
  await expect(page.getByTestId('actions-waiting')).toHaveCount(0);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
