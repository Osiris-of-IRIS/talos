/**
 * Runtime smoke (ADR-0049 amendment, 2026-12-13): after dependency upgrades (React 19, React
 * Router 7, …) every route, every artifact read page and editor, and every tab renders without a
 * console error or an uncaught page error. Decision IDs: ADR-0049, ADR-0047, ADR-0002.
 * Covers TEST-SMOKE-E2E-01 (feature_registry PLAT-010).
 */
import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const data = (f: string) => fileURLToPath(new URL(`../data/${f}`, import.meta.url));

const STATIC_ROUTES = [
  '/',
  '/catalogs',
  '/profiles',
  '/profiles/new',
  '/profiles/assistant',
  '/component-definitions',
  '/component-definitions/new',
  '/component-definitions/assistant',
  '/ssps',
  '/ssps/new',
  '/ssp-groups',
  '/processes',
  '/processes/new',
  '/risks',
  '/library',
  '/assets',
  '/bootstrap',
  '/settings',
  '/dashboard',
  '/architecture',
  '/settings?tab=automation',
  '/faq',
  '/assessment-plans',
  '/assessment-plans/assistant',
  '/assessment-results',
  '/poams',
  '/mappings',
  '/starchart',
];

/** Console errors and uncaught exceptions, ignoring the browser's own network noise. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Failed to load resource|net::ERR_/.test(text)) return;
    errors.push(`console.error: ${text}`);
  });
  return errors;
}

async function visitTabs(page: Page) {
  const tabs = page.getByRole('tab');
  const n = await tabs.count();
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
  }
}

async function uuidOf(page: Page, listPath: string, itemTestId: string): Promise<string> {
  await page.goto(`/#${listPath}`);
  const href = await page.getByTestId(itemTestId).first().getByRole('link').first().getAttribute('href');
  const m = /([0-9a-f-]{36})/.exec(href ?? '');
  expect(m, `uuid link in ${listPath}`).not.toBeNull();
  return m![1]!;
}

test('every route, read page, editor and tab renders without runtime errors', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);

  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-tailored.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);
  await page.goto('/#/component-definitions');
  await page.getByTestId('compdef-upload-input').setInputFiles(data('component-definition-minimal.json'));
  await expect(page.getByTestId('compdef-item')).toHaveCount(1);
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-on-tailored-profile.json'));
  await expect(page.getByTestId('ssp-item')).toHaveCount(1);
  await page.goto('/#/assessment-plans');
  await page.getByTestId('ap-upload-input').setInputFiles(data('assessment-plan-minimal.json'));
  await expect(page.getByTestId('ap-item')).toHaveCount(1);
  await page.goto('/#/assessment-results');
  await page.getByTestId('ar-upload-input').setInputFiles(data('assessment-results-minimal.json'));
  await expect(page.getByTestId('ar-item')).toHaveCount(1);
  await page.goto('/#/poams');
  await page.getByTestId('poam-upload-input').setInputFiles(data('poam-minimal.json'));
  await expect(page.getByTestId('poam-item')).toHaveCount(1);

  await page.goto('/#/mappings');
  await page.getByTestId('mapping-upload-input').setInputFiles(data('mapping-collection-minimal.json'));
  await expect(page.getByTestId('mapping-item')).toHaveCount(1);

  for (const route of STATIC_ROUTES) {
    await page.goto(`/#${route}`);
    await expect(page.locator('main').first(), route).toBeVisible();
  }

  const pages: [string, string, string][] = [
    ['/catalogs', 'catalog-item', 'catalog-detail'],
    ['/profiles', 'profile-item', 'profile-detail'],
    ['/component-definitions', 'compdef-item', 'compdef-detail'],
    ['/ssps', 'ssp-item', 'ssp-detail'],
    ['/assessment-plans', 'ap-item', 'ap-detail'],
    ['/assessment-results', 'ar-item', 'ar-detail'],
    ['/poams', 'poam-item', 'poam-detail'],
    ['/mappings', 'mapping-item', 'mapping-detail'],
  ];
  for (const [list, item, detail] of pages) {
    const uuid = await uuidOf(page, list, item);
    await page.goto(`/#${list}/${uuid}`);
    await expect(page.getByTestId(detail)).toBeVisible();
    await visitTabs(page);
    if (list !== '/catalogs' && list !== '/mappings') {
      await page.goto(`/#${list}/${uuid}/edit`);
      await expect(page.getByRole('tablist')).toBeVisible();
      await visitTabs(page);
    }
  }

  expect(errors).toEqual([]);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
