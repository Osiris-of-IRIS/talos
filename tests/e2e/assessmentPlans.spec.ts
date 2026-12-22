/**
 * E2E: Assessment Plan major flow (ADR-0057, ticket #11a) — upload a catalog, profile and SSP; the
 * profile gets an instruction of its own; the assistant plans the SSP as a tagged run and takes it over;
 * editing a row marks it "edited"; a task gets a period and subjects; the list filters by the run and offers the run's zip. Follows docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0057, ADR-0068. Covers TEST-AP-05.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

test('plan an SSP with the assistant, edit a row, find the run in the list', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-tailored.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);

  // The profile says how to check its control (ADR-0068): the plan takes it over.
  await page.getByTestId('profile-item').getByRole('link').click();
  await expect(page.getByTestId('profile-detail')).toBeVisible();
  await page.goto(`${page.url().split('?')[0]}/edit`);
  await page.getByTestId('tab-modify').click();
  await page.getByTestId('modify-control-toggle').first().click();
  await page.getByTestId('ap-method-details').click();
  await page.getByTestId('ap-instruction-textarea').first().fill('Compare the inventory with the network scan.');
  await expect(page.getByTestId('ap-source')).toHaveText('this profile');
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('profile-detail')).toBeVisible();

  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-on-tailored-profile.json'));
  await expect(page.getByTestId('ssp-item')).toHaveCount(1);

  // From the landing page to the list, then the assistant.
  await page.goto('/');
  await page
    .locator('main')
    .getByRole('link', { name: /Assessment Plans/ })
    .click();
  await expect(page.getByTestId('ap-empty')).toBeVisible();
  await page.getByTestId('ap-assistant-link').click();

  await page.getByTestId('ap-run-title').fill('Audit 2027-Q1');
  await page
    .getByTestId('ap-scope-ssp-select')
    .selectOption({ label: 'SSP on the tailored profile' });
  const item = page.getByTestId('ap-preview-item');
  await expect(item).toHaveAttribute('data-usable', 'true');
  await expect(item).toContainText('1 control(s) to assess');
  await page.getByTestId('ap-generate').click();
  await expect(page.getByTestId('ap-result')).toContainText(
    '1 assessment plan(s) created, tagged "Audit 2027-Q1"',
  );

  await page.getByTestId('ap-result').getByRole('link').click();
  await expect(page.getByTestId('ap-detail')).toBeVisible();
  await page.getByTestId('tab-import-ssp').click();
  await expect(page.getByTestId('ap-import-ssp')).toContainText('SSP on the tailored profile');
  await page.getByTestId('tab-controls').click();
  await expect(page.getByTestId('ap-control-row')).toHaveCount(1);
  await expect(page.getByTestId('ap-source')).toHaveText('profile');
  await expect(page.getByTestId('ap-control-row')).toContainText('Compare the inventory with the network scan.');

  await page.getByTestId('ap-edit').click();
  // The read page has the same tabs and stays until the editor has loaded.
  await expect(page.getByTestId('ap-editor')).toBeVisible();
  await page.getByTestId('tab-controls').click();
  await page
    .getByTestId('ap-objective-input')
    .fill('Determine whether the asset inventory is complete.');
  await expect(page.getByTestId('ap-source')).toHaveText('edited');
  await page.getByTestId('tab-tasks').click();
  await page.getByTestId('ap-task-add').click();
  await page.getByTestId('ap-task-title').fill('Interview the administrators');
  await page.getByTestId('ap-task-timing').selectOption('range');
  await page.getByTestId('ap-task-start').fill('2027-02-01');
  await page.getByTestId('ap-task-end').fill('2027-02-05');
  await page.getByTestId('ap-task-all-component').check();
  await page.getByTestId('save-ap').click();
  await expect(page.getByTestId('ap-detail')).toBeVisible();
  await page.getByTestId('tab-controls').click();
  await expect(page.getByTestId('ap-control-row')).toContainText(
    'Determine whether the asset inventory is complete.',
  );
  await expect(page.getByTestId('ap-control-row')).toContainText('Compare the inventory with the network scan.');
  await page.getByTestId('tab-tasks').click();
  await expect(page.getByTestId('ap-task-view')).toContainText('2027-02-01 – 2027-02-05');
  await expect(page.getByTestId('ap-task-view')).toContainText('All components');

  await page.goto('/#/assessment-plans');
  await page.getByTestId('ap-run-filter').selectOption('Audit 2027-Q1');
  await expect(page.getByTestId('ap-item')).toHaveCount(1);
  await expect(page.getByTestId('ap-keyword')).toHaveText(/Audit 2027-Q1/);
  const download = page.waitForEvent('download');
  await page.getByTestId('ap-run-download').click();
  expect((await download).suggestedFilename()).toBe('assessment-run-audit-2027-q1.zip');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
