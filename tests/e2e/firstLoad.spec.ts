/**
 * E2E: what the first visit loads (ADR-0074) — one language, no other page, no heavy image; a language that
 * cannot be fetched keeps the old one; a page whose file is gone offers a reload.
 * Decision IDs: ADR-0001, ADR-0074. Covers TEST-SIZE-04.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('one language, no page code, a light image', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto('/');
  await expect(page.getByTestId('landing-hero')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  expect(urls.some((u) => u.includes('locales/de.json'))).toBe(true);
  expect(urls.some((u) => u.includes('locales/en.json'))).toBe(false);
  expect(urls.some((u) => /features\/(ssps|profiles|bootstrap)\/\w+Page/.test(u))).toBe(false);
  expect(urls.some((u) => u.includes('hero_background') && u.includes('.webp'))).toBe(true);

  await page.getByTestId('language-switcher').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(urls.some((u) => u.includes('locales/en.json'))).toBe(true);
});

test('while a page loads, the previous one is gone: a click there would cancel the navigation', async ({ page }) => {
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(fileURLToPath(new URL('../data/profile-minimal.json', import.meta.url)));
  await page.getByTestId('profile-item').getByRole('link').first().click();
  await expect(page.getByTestId('profile-detail')).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/ProfileEditorPage/, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByTestId('profile-edit').click();
  await expect(page.locator('main[aria-busy="true"]')).toBeAttached();
  await expect(page.getByTestId('profile-detail')).toBeHidden();
  release();
  await expect(page.getByTestId('save-profile')).toBeVisible();
});

test('files that cannot be fetched', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('landing-hero')).toBeVisible();
  await page.route(/locales\/en\.json|ProfilesListPage/, (route) => route.abort());
  await page.getByTestId('language-switcher').selectOption('en');
  await expect(page.getByTestId('toast').filter({ hasText: 'English' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.goto('/#/profiles');
  await expect(page.getByTestId('page-load-reload')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
