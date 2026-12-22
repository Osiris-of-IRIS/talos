/**
 * E2E: bulk artifact selection — select multiple, download as a zip (an item without a creator is
 * neither skipped nor a draft: it downloads normally with a warning toast — PO 2026-12-05/06),
 * delete multiple with confirmation. Follows the E2E convention in docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0027, ADR-0040, ADR-0019 (feature IMPL-001).
 * Covers TEST-CDEF-03.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { useEnglishUi } from './i18nHelpers';

const noCreatorFixture = fileURLToPath(
  new URL('../data/component-definition-minimal.json', import.meta.url),
);
const withCreatorFixture = fileURLToPath(
  new URL('../data/component-definition-with-creator.json', import.meta.url),
);
const catalogFixture = fileURLToPath(new URL('../data/catalog-minimal.json', import.meta.url));

test('select multiple component-definitions, download as a zip (the one without a creator with a warning, not a draft), then delete them', async ({
  page,
}) => {
  // The catalog one of them takes its controls from: without it that one would be a draft (ADR-0067).
  const catalog = JSON.parse(readFileSync(catalogFixture, 'utf-8')) as { catalog: { metadata: { title: string } } };
  catalog.catalog.metadata.title = 'Source Catalog';
  await page.goto('/#/catalogs');
  await page
    .getByTestId('catalog-upload-input')
    .setInputFiles({ name: 'catalog.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(catalog)) });
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/component-definitions');
  await useEnglishUi(page);
  await page.getByTestId('compdef-upload-input').setInputFiles(noCreatorFixture);
  await page.getByTestId('compdef-upload-input').setInputFiles(withCreatorFixture);
  await expect(page.getByTestId('compdef-item')).toHaveCount(2);

  // Select all via the header checkbox.
  await page.getByTestId('compdef-select-all').check();
  await expect(page.getByTestId('compdef-selected-count')).toContainText('2');

  // Both are compliant (a missing creator is only a warning, PO 2026-12-06): the zip downloads at
  // once, without draft entries, and one toast names the creator warning.
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('compdef-download-selected').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  await expect(page.getByTestId('export-dialog')).toHaveCount(0);
  const names = Object.keys(unzipSync(new Uint8Array(readFileSync((await download.path())!))));
  expect(names).toHaveLength(2);
  expect(names.filter((n) => n.endsWith('-draft.json'))).toHaveLength(0);
  const warning = page.getByTestId('toast').filter({ hasText: 'No creator assigned (warning, ADR-0019)' });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('Passwortrichtlinie');

  // Delete the (still fully) selected items — confirm() is auto-accepted below.
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('compdef-delete-selected').click();
  await expect(page.getByTestId('compdef-empty')).toBeVisible();
});

test('cancelling the delete-confirmation dialog leaves the selection untouched', async ({ page }) => {
  await page.goto('/#/component-definitions');
  await page.getByTestId('compdef-upload-input').setInputFiles(withCreatorFixture);
  await page.getByTestId('compdef-select-item').check();

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByTestId('compdef-delete-selected').click();
  await expect(page.getByTestId('compdef-item')).toHaveCount(1);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
