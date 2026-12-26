/**
 * E2E: icons, form fields and the sidebar in a real browser (ADR-0082). Every icon is drawn inside its square; the controls of
 * a row stand on one line; a file field works with the keyboard; closed, the sidebar is a rail of links, on a phone a
 * menu over the page. Decision IDs: ADR-0001, ADR-0082. Covers TEST-POLISH-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { ICON_PATHS } from '../../src/shared/icon/paths';
import { useEnglishUi } from './i18nHelpers';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
});

test('every icon fits its square', async ({ page }) => {
  await page.goto('/#/settings');
  const boxes = await page.evaluate((paths) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    return Object.entries(paths).map(([name, d]) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
      const { x, y, width, height } = path.getBBox();
      return { name, inside: x >= 0.9 && y >= 0.9 && x + width <= 23.1 && y + height <= 23.1, centred: Math.abs(x + width / 2 - 12) < 1.6 && Math.abs(y + height / 2 - 12) < 2.1 };
    });
  }, ICON_PATHS);
  expect(boxes.filter((b) => !b.inside || !b.centred)).toEqual([]);
});

test('the fields of a row and their button stand on one line', async ({ page }) => {
  await page.goto('/#/ssp-groups');
  await page.getByTestId('ssp-groups-new').click();
  const middles = await Promise.all(
    ['ssp-group-new-title', 'ssp-group-new-parent', 'ssp-group-add'].map(async (id) => {
      const box = (await page.getByTestId(id).boundingBox())!;
      return box.y + box.height / 2;
    }),
  );
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2.5);
});

test('a file field opens with the keyboard and speaks the language of the app', async ({ page }) => {
  // Listening starts with the page: started just before the key is pressed, it can miss the dialog.
  page.on('filechooser', () => {});
  await page.goto('/#/assets');
  await expect(page.getByTestId('assets-upload-types-drop')).toContainText('Keine Datei gewählt');
  await page.getByTestId('assets-upload-types').focus();
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles({ name: 'types.csv', mimeType: 'text/csv', buffer: Buffer.from('uuid,title\n') });
  await expect(page.getByTestId('assets-upload-types-drop')).toContainText('types.csv');
});

test('the closed sidebar is a rail of links', async ({ page }) => {
  await page.goto('/#/ssps');
  await useEnglishUi(page);
  await page.getByTestId('sidebar-toggle').click();
  await page.getByTestId('sidebar-rail').getByRole('link', { name: 'Catalogs' }).click();
  await expect(page.getByTestId('catalog-list')).toBeVisible();
  await expect(page.getByTestId('sidebar-rail')).toBeVisible();
});

test('on a phone the menu opens over the page and leaves it its full width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/#/ssps');
  await useEnglishUi(page);
  const width = async () => (await page.getByTestId('ssp-list').boundingBox())!.width;
  expect(await width()).toBe(390);
  await expect(page.getByTestId('sidebar-rail')).toBeHidden();
  await page.getByTestId('sidebar-toggle').click();
  await expect(page.getByTestId('sidebar-nav')).toBeVisible();
  expect(await width()).toBe(390);
  await page.getByTestId('sidebar-nav').getByRole('link', { name: 'Catalogs' }).click();
  await expect(page.getByTestId('catalog-list')).toBeVisible();
  await expect(page.getByTestId('sidebar-nav')).toHaveCount(0);

  // A search result leads away without a link.
  await page.getByTestId('catalog-upload-input').setInputFiles(fileURLToPath(new URL('../data/catalog-minimal.json', import.meta.url)));
  await expect(page.getByTestId('catalog-item')).toBeVisible();
  await page.getByTestId('sidebar-toggle').click();
  await page.getByTestId('global-search-input').fill('Kernel');
  await page.getByTestId('es-result').first().click();
  await expect(page).toHaveURL(/#\/catalogs\/.+/);
  await expect(page.getByTestId('sidebar-nav')).toHaveCount(0);
});
