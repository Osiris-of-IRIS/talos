/**
 * E2E: app update with two tabs (ADR-0004, amended 2026-12-22). The new version waits for a tab with the older
 * database and goes on once it is closed; a tab that has become the older one offers a reload.
 * Decision IDs: ADR-0001, ADR-0004. Covers TEST-DBUPDATE-02.
 */
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const source = readFileSync(fileURLToPath(new URL('../../src/data/db.ts', import.meta.url)), 'utf-8');
const DB_VERSION = Number(/DB_VERSION = (\d+)/.exec(source)![1]);

/** A tab of the same site that holds the database open at `version`, as another release of TALOS would. */
async function tabWithDatabase(context: BrowserContext, version: number): Promise<Page> {
  const tab = await context.newPage();
  await tab.route('**/other-release', (r) => r.fulfill({ contentType: 'text/html', body: '<p>other release</p>' }));
  await tab.goto('/talos/other-release');
  await tab.evaluate((v) => {
    const request = indexedDB.open('talos', v);
    Object.assign(window, { held: request }); // an unreferenced connection may be closed by the browser
    request.onsuccess = () => (document.title = 'open');
  }, version);
  return tab;
}

test('the new version waits for an older tab and goes on when it is closed', async ({ page, context }) => {
  const old = await tabWithDatabase(context, DB_VERSION - 1);
  await expect(old).toHaveTitle('open');
  await page.goto('/#/catalogs');
  // In the default language: the user's settings are in the database that is waited for.
  await expect(page.getByTestId('update-notice')).toContainText('in einem anderen Tab');
  await old.close();
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
  await expect(page.getByTestId('catalog-empty')).toBeVisible();
});

test('an older tab offers a reload, which lets the new version start', async ({ page, context }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await expect(page.getByTestId('catalog-empty')).toBeVisible();
  const newer = await tabWithDatabase(context, DB_VERSION + 1);
  await expect(page.getByTestId('update-notice')).toContainText('Save your changes');
  await expect(newer).not.toHaveTitle('open');
  await page.getByTestId('update-reload').click();
  await expect(newer).toHaveTitle('open');
});
