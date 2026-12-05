/**
 * E2E: bulk artifact selection — select multiple, download as a zip (an item without a creator is
 * no longer skipped: it is a draft, named in the draft dialog and zipped as `…-draft.json` — PO
 * 2026-12-05), delete multiple with confirmation. Follows the E2E convention in docs/testing.md.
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

test('select multiple component-definitions, download as a zip (the one without a creator as a draft), then delete them', async ({
  page,
}) => {
  await page.goto('/#/component-definitions');
  await useEnglishUi(page);
  await page.getByTestId('compdef-upload-input').setInputFiles(noCreatorFixture);
  await page.getByTestId('compdef-upload-input').setInputFiles(withCreatorFixture);
  await expect(page.getByTestId('compdef-item')).toHaveCount(2);

  // Select all via the header checkbox.
  await page.getByTestId('compdef-select-all').check();
  await expect(page.getByTestId('compdef-selected-count')).toContainText('2');

  // The item without a creator is a draft: the dialog names it and the missing creator.
  await page.getByTestId('compdef-download-selected').click();
  const dialog = page.getByTestId('export-dialog');
  await expect(dialog).toContainText('Passwortrichtlinie');
  await expect(dialog).toContainText('No creator assigned (TALOS rule, ADR-0019)');
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByTestId('export-draft-download').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const names = Object.keys(unzipSync(new Uint8Array(readFileSync((await download.path())!))));
  expect(names).toHaveLength(2);
  expect(names.filter((n) => n.endsWith('-draft.json'))).toHaveLength(1);
  // No "skipped" warning any more (the only toast is the upload's compliance warning).
  await expect(page.getByTestId('toast').filter({ hasText: 'skipped' })).toHaveCount(0);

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
