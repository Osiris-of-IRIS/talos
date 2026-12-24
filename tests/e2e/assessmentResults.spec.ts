/**
 * E2E: Assessment Results major flow (ADR-0058, ticket #11b) — plan an SSP, "Record results" on the
 * plan, record one control as not satisfied with evidence, save; the read page and the list show the
 * outcome counts. Follows docs/testing.md. Decision IDs: ADR-0001, ADR-0058. Covers TEST-AR-03.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

test('record results for a plan and see the outcome counts', async ({ page }) => {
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
  await expect(page.getByTestId('ar-editor')).toBeVisible();
  const row = page.getByTestId('ar-row');
  await expect(row).toHaveCount(1);
  await row.getByTestId('ar-outcome').selectOption('not-satisfied');
  await row.getByTestId('ar-evidence').fill('The inventory misses the new printers.');
  await row.getByTestId('ar-date').fill('2026-12-15');
  await page.getByTestId('save-ar').click();

  await expect(page.getByTestId('ar-detail')).toBeVisible();
  await expect(page.getByTestId('ar-summary').first()).toContainText('0 satisfied · ✗ 1 not satisfied · ○ 0 not assessed');
  await page.getByTestId('tab-results').click();
  await expect(page.getByTestId('ar-outcome-view')).toHaveText('not satisfied');
  await expect(page.getByTestId('ar-row')).toContainText('2026-12-15');

  await page.goto('/#/assessment-results');
  await expect(page.getByTestId('ar-item')).toHaveCount(1);
  await expect(page.getByTestId('ar-keyword')).toHaveText(/Audit 2027-Q1/);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
