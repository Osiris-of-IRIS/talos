/**
 * E2E: POA&M major flow (ADR-0059, ticket #11c) — plan an SSP, record a control as not satisfied,
 * "Create POA&M" on the results, set owner, due date and status, save; the read page and the list
 * show the item and the counts; the dashboard's Assessment State shows the control as currently not
 * satisfied with one open POA&M item (ADR-0060). Follows docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0059, ADR-0060. Covers TEST-POAM-03.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

test('from a not-satisfied result to a POA&M item with owner, due date and status', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-tailored.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-on-tailored-profile.json'));
  await expect(page.getByTestId('ssp-item')).toHaveCount(1);

  await page.goto('/#/assessment-plans/assistant');
  await page.getByTestId('ap-run-title').fill('Audit 2027-Q1');
  await page.getByTestId('ap-scope-ssp-select').selectOption({ label: 'SSP on the tailored profile' });
  await expect(page.getByTestId('ap-preview-item')).toHaveAttribute('data-usable', 'true');
  await page.getByTestId('ap-generate').click();
  await page.getByTestId('ap-result').getByRole('link').click();
  await page.getByTestId('ap-record-results').click();
  const row = page.getByTestId('ar-row');
  await row.getByTestId('ar-outcome').selectOption('not-satisfied');
  await row.getByTestId('ar-evidence').fill('The inventory misses the new printers.');
  await page.getByTestId('save-ar').click();
  await expect(page.getByTestId('ar-detail')).toBeVisible();

  await page.getByTestId('ar-create-poam').click();
  await expect(page.getByTestId('poam-editor')).toBeVisible();
  const item = page.getByTestId('poam-row');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('The inventory misses the new printers.');
  await item.getByTestId('poam-owner').fill('Erika Mustermann');
  await item.getByTestId('poam-due').fill('2027-03-31');
  await item.getByTestId('poam-status').selectOption('remediating');
  await page.getByTestId('save-poam').click();

  await expect(page.getByTestId('poam-detail')).toBeVisible();
  await expect(page.getByTestId('poam-summary').first()).toContainText('1 open');
  await page.getByTestId('tab-items').click();
  await expect(page.getByTestId('poam-row')).toContainText('Erika Mustermann');
  await expect(page.getByTestId('poam-row')).toContainText('2027-03-31');
  await expect(page.getByTestId('poam-status-view')).toHaveText('in progress');
  await page.getByTestId('tab-source').click();
  await expect(page.getByTestId('poam-source')).toContainText('SSP on the tailored profile');

  await page.goto('/#/poams');
  await expect(page.getByTestId('poam-item')).toHaveCount(1);
  await expect(page.getByTestId('poam-keyword')).toHaveText(/Audit 2027-Q1/);

  await page.goto('/#/dashboard?tab=assessments');
  await page.getByTestId('dashboard-assessment-totals-info-toggle').click();
  await expect(page.getByTestId('dashboard-assessment-window')).toContainText('at most 12 month(s) old');
  await page.keyboard.press('Escape');
  await page.getByTestId('dashboard-assessment-by-ssp-toggle').click();
  const dashRow = page.getByTestId('dashboard-assessment-table').locator('tbody tr');
  await expect(dashRow).toHaveCount(1);
  // satisfied 0 · not satisfied 1 · outdated 0 · never 0 · 100 % · today · 1 open
  await expect(dashRow.locator('td').nth(2)).toHaveText('1');
  await expect(dashRow.locator('td').nth(5)).toHaveText('100 %');
  await expect(dashRow.locator('td').nth(7)).toContainText('1 open');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
