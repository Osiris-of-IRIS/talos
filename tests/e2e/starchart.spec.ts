/**
 * E2E: the starchart (ADR-0075) under the real CSP — from a selected mapping to the chart, pointing at a star shows
 * its control, a click keeps it open, the light and the dark sky differ, and the address brings the chart back.
 * Decision IDs: ADR-0001, ADR-0075. Covers TEST-STAR-06.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url));

/** The colour of the sky in the upper right corner, and how many different colours the chart has. */
const look = (page: Page) =>
  page.getByTestId('starchart-canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set<number>();
    for (let i = 0; i < data.length; i += 4) colors.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    return { sky: data[4 * (canvas.width - 5)]! + data[4 * (canvas.width - 5) + 1]!, colors: colors.size };
  });

test('from the selected mapping to a control', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(bsi('grundschutz-plusplus-community-institute-excerpt.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/mappings');
  await page.getByTestId('mapping-upload-input').setInputFiles(bsi('iso27001-mapping-excerpt.json'));
  await page.getByTestId('mapping-select-item').check();
  await page.getByTestId('mapping-starchart-selected').click();

  await expect(page.getByTestId('starchart-canvas')).toHaveAccessibleName(/Star chart: \d+ controls, [1-9]\d* relationships/);
  await expect.poll(async () => (await look(page)).colors).toBeGreaterThan(200);
  const light = await look(page);
  while (await page.getByTestId('toast-dismiss').count()) await page.getByTestId('toast-dismiss').first().click();
  await page.getByTestId('theme-toggle').click();
  await expect.poll(async () => (await look(page)).sky).toBeLessThan(light.sky / 2);

  // The camera flies to a control that was searched: its star is in the middle.
  await page.getByTestId('starchart-find').fill('5.17');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('starchart-relations')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(1300);
  const box = (await page.getByTestId('starchart-canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await expect(page.getByTestId('starchart-card')).toContainText('5.17');
  await page.mouse.click(x, y);
  await page.getByTestId('starchart-relation').first().click();
  await expect(page.getByTestId('starchart-details').getByTestId('control-display')).toBeVisible();

  // The picture is 4K wide, whatever the size of the window; an empty one would be much smaller.
  const savePng = async (background: 'transparent' | 'black') => {
    await page.getByTestId('starchart-export-toggle').click();
    const download = page.waitForEvent('download');
    await page.getByTestId(`starchart-export-${background}`).click();
    const png = readFileSync(await (await download).path());
    return { width: png.readUInt32BE(16), bytes: png.length }; // the header says how wide it is
  };
  for (const background of ['transparent', 'black'] as const) {
    const { width, bytes } = await savePng(background);
    expect(width).toBe(3840);
    expect(bytes).toBeGreaterThan(100_000);
  }

  const related = await page.getByTestId('starchart-canvas').getAttribute('aria-label');
  await page.getByTestId('starchart-unrelated').getByRole('checkbox').check();
  await expect(page.getByTestId('starchart-canvas')).not.toHaveAttribute('aria-label', related!);

  await page.reload();
  await expect(page.getByTestId('starchart-canvas')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
