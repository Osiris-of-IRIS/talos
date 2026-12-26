/**
 * E2E: the implementation of two SSPs as one Excel file, filled in outside of TALOS, loaded, and accepted (ADR-0109).
 * Decision IDs: ADR-0001, ADR-0109. Covers TEST-EXCEL-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

test('an Excel file goes out, comes back, and its change is accepted', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-minimal.json'));
  await page.getByTestId('ssp-select-all').check();
  await page.getByTestId('ssp-excel-save').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('names weaknesses');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('excel-save').click()]);
  expect(download.suggestedFilename()).toMatch(/^talos-.*\.xlsx$/);

  // What Excel would do: another text in the column "How it is implemented".
  const files = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
  const sheet = 'xl/worksheets/sheet1.xml';
  const before = strFromU8(files[sheet]!);
  const after = before.replace(/<c r="F2" s="(\d)"(?:\/>|[^]*?<\/c>)/, '<c r="F2" s="$1" t="inlineStr"><is><t>Filled in by the admin</t></is></c>');
  expect(after).not.toBe(before);
  const buffer = Buffer.from(zipSync({ ...files, [sheet]: strToU8(after) }));

  await page.getByTestId('ssp-excel-load').click();
  await page.getByTestId('excel-person').fill('Ines Okoye');
  await page.getByTestId('excel-file').setInputFiles({ name: 'back.xlsx', mimeType: 'application/octet-stream', buffer });
  await page.getByTestId('excel-load').click();
  await expect(page.getByTestId('excel-result')).toContainText('1 change');
  await page.getByRole('link', { name: 'See the proposals' }).click();
  await expect(page.getByTestId('automation-call')).toContainText('Ines Okoye');
  await page.getByTestId('automation-accept').click(); // a single one has no button for all
  await expect(page.getByTestId('automation-none')).toBeVisible();

  await page.goto('/#/ssps');
  await page.getByTestId('ssp-item-link').first().click();
  await page.getByRole('tab', { name: /Control implementation/ }).click();
  await expect(page.getByTestId('ssp-section-control-impl')).toContainText('Filled in by the admin');
});
