/**
 * E2E: a list of 1,000 controls. The browser skips the rows out of sight, yet everything about them works: tooltips are not cut
 * off, the keyboard reaches them, the text search of the browser finds them.
 * Decision IDs: ADR-0001, ADR-0097, ADR-0016. Covers TEST-LONGLIST-E2E-01.
 */
import { test, expect, type Page } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const COUNT = 1000;
const catalog = {
  catalog: {
    uuid: 'eeeeeeee-0000-4000-8000-000000000097',
    metadata: { title: 'Long catalog', 'last-modified': '2026-12-24T10:00:00Z', version: '1.0.0', 'oscal-version': '1.2.3' },
    controls: Array.from({ length: COUNT }, (_, i) => ({
      id: `L.${i + 1}`,
      title: `Control number ${i + 1}`,
      props: [{ name: 'sec_level', value: i % 2 ? 'erhöht' : 'normal-SdT' }],
      parts: [
        { id: `L.${i + 1}_stm`, name: 'statement', prose: `Do what number ${i + 1} says.` },
        { id: `L.${i + 1}_gdn`, name: 'guidance', prose: 'A long explanation. '.repeat(20) },
      ],
    })),
  },
};

/** Rows the browser has drawn: the content of the others is skipped. */
const drawn = (page: Page, testId: string) =>
  page.getByTestId(testId).getByTestId('control-headline').evaluateAll((all) => all.filter((e) => e.checkVisibility({ contentVisibilityAuto: true })).length);

test.beforeEach(async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles({ name: 'long.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(catalog)) });
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
});

test('the checklist draws what is visible, and nothing is lost', async ({ page }) => {
  await page.goto('/#/profiles/new');
  await page.getByTestId('tab-imports').click();
  await page.getByTestId('profile-import-picker-input').fill('Long');
  await page.getByText('Long catalog').click();
  await page.getByTestId('profile-import-add').click();
  await page.getByTestId('profile-import-mode-by-id').check();
  const rows = page.getByTestId('control-checklist-item');
  await expect(rows).toHaveCount(COUNT);
  expect(await drawn(page, 'control-checklist-item')).toBeLessThan(100);

  // No tooltip is built in advance (ADR-0016 §4). The one shown hangs over the rows below its own.
  await expect(page.getByTestId('control-tooltip')).toHaveCount(0);
  const row = rows.nth(1);
  await row.scrollIntoViewIfNeeded();
  await row.getByTestId('control-headline').hover();
  const tooltip = row.getByTestId('control-tooltip');
  await expect(tooltip).toBeVisible();
  const isOnTop = await tooltip.evaluate((tip) => {
    const { left, bottom } = tip.getBoundingClientRect();
    return tip.contains(document.elementFromPoint(left + 20, Math.min(bottom, innerHeight) - 8));
  });
  expect(isOnTop).toBe(true);
  // The mouse can move into it; Escape closes it.
  await tooltip.hover({ position: { x: 40, y: 20 } });
  await expect(page.getByTestId('control-tooltip')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);

  // By keyboard: focus the last box, choose it, and it is in view.
  const last = rows.last().getByRole('checkbox');
  await last.focus();
  await page.keyboard.press('Space');
  await expect(last).toBeChecked();
  await expect(rows.last()).toBeInViewport();
});

test('the text search of the browser finds a control far below', async ({ page }) => {
  await page.getByTestId('catalog-item').getByRole('link', { name: 'Long catalog' }).click();
  await page.getByTestId('tab-controls').click();
  await expect(page.getByTestId('catalog-control')).toHaveCount(COUNT);
  expect(await drawn(page, 'catalog-control')).toBeLessThan(100);
  expect(await page.evaluate(() => (window as unknown as { find(text: string): boolean }).find('Control number 987'))).toBe(true);
  await expect(page.getByTestId('catalog-control').nth(986)).toBeInViewport();
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
