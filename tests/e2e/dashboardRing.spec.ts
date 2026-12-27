/**
 * E2E: the ring on the dashboard (ADR-0076) with the example environment — names, marks and figures in a real browser,
 * a segment leads to its SSP, a group opened by keyboard keeps the focus, nothing is wider than a narrow window, PNG export
 * under the real CSP in both kinds, and no movement with `prefers-reduced-motion`.
 * Decision IDs: ADR-0001, ADR-0076. Covers TEST-DASH-11.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { useEnglishUi } from './i18nHelpers';

async function openDashboard(page: Page) {
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
  await page.goto('/#/dashboard');
  await expect(page.getByTestId('ring')).toBeVisible();
}

/** Width of a PNG, and the mean brightness and opacity of its first pixels, read by the browser. */
async function savePng(page: Page, background: 'transparent' | 'black') {
  await page.getByTestId('ring-export-toggle').click();
  const download = page.waitForEvent('download');
  await page.getByTestId(`ring-export-${background}`).click();
  const png = readFileSync(await (await download).path());
  const look = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.width, image.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set<number>();
    for (let i = 0; i < data.length; i += 40) if (data[i + 3] === 255) colors.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    return { width: image.width, corner: [...data.slice(0, 4)], colors: colors.size };
  }, png.toString('base64'));
  return look;
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/assets');
  await useEnglishUi(page);
});

test('state at a glance, export, and the way to an SSP', async ({ page }) => {
  await openDashboard(page);
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('69 %');
  await expect(page.getByTestId('ring-figure-assessed')).toContainText('32 %');
  await expect(page.getByTestId('ring-figure-open')).toContainText('17');
  await expect(page.getByTestId('ring-figure-overdue')).toContainText('3');
  await expect(page.getByTestId('ring').locator('[data-mark="overdue"]')).toHaveCount(3);
  await expect(page.getByTestId('ring').locator('[data-mark="open"]')).toHaveCount(14);

  expect(await savePng(page, 'transparent')).toMatchObject({ width: 3840, corner: [0, 0, 0, 0] });
  const black = await savePng(page, 'black');
  expect(black).toMatchObject({ width: 3840, corner: [0, 0, 0, 255] });
  expect(black.colors).toBeGreaterThan(20);

  const link = page.getByTestId('ring').getByRole('link', { name: /^ISMS:/ });
  await link.focus();
  await expect(page.getByTestId('ring-middle')).toContainText('ISMS');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ISMS');
});

test('the Enter key opens a group and the focus stays in the ring, there and back', async ({ page }) => {
  await openDashboard(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('talos');
      open.onsuccess = () => resolve(open.result);
    });
    const [ssp] = await new Promise<{ uuid: string; artifact: { uuid: string; metadata: { title: string; props?: object[] } } }[]>((resolve) => {
      const all = db.transaction('ssps').objectStore('ssps').getAll();
      all.onsuccess = () => resolve(all.result);
    });
    const tx = db.transaction(['ssps', 'sspGroups'], 'readwrite');
    const group = crypto.randomUUID();
    tx.objectStore('sspGroups').put({ uuid: group, title: 'Webserver' });
    for (let i = 10; i < 34; i++) {
      const copy = structuredClone(ssp!);
      copy.uuid = copy.artifact.uuid = crypto.randomUUID();
      copy.artifact.metadata.title = `Webserver Produktion Nr. ${i}`;
      copy.artifact.metadata.props = [{ name: 'groups', ns: 'https://osiris-of-iris.github.io/talos/ns', value: group }];
      tx.objectStore('ssps').put(copy);
    }
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  const ring = page.getByTestId('ring');
  await ring.getByRole('link', { name: /^Webserver \(24/ }).focus();
  await page.keyboard.press('Enter');
  await expect(ring.getByRole('link')).toHaveCount(24);
  await expect(ring.getByRole('link').first()).toBeFocused();
  // The segment itself is marked; a frame around its bounding box would cross the ring.
  await expect(ring.getByRole('link').first()).toHaveCSS('outline-style', 'none');
  const names = await ring.locator('.ring-title').allTextContents();
  expect(new Set(names).size).toBe(24);
  await page.getByTestId('ring-all').focus();
  await page.keyboard.press('Enter');
  await expect(ring.getByRole('link', { name: /^Webserver \(24/ })).toBeFocused();
  // "Back" and "forward" of the browser go the same way.
  await page.goBack();
  await expect(ring.getByRole('link')).toHaveCount(24);
  await expect(ring.getByRole('link').first()).toBeFocused();
  await page.goBack();
  await expect(ring.getByRole('link', { name: /^Webserver \(24/ })).toBeFocused();
  await page.goForward();
  await expect(ring.getByRole('link').first()).toBeFocused();
});

test('a narrow window, in both themes, without movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 780 });
  await openDashboard(page);
  await expect(page.getByTestId('ring-list')).toBeVisible();
  const segment = page.locator('.ring-implemented').first();
  const color = () => segment.evaluate((e) => getComputedStyle(e).stroke);
  const light = await color();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(await page.getByTestId('ring').evaluate((e) => e.getAnimations({ subtree: true }).length)).toBe(0);
  while (await page.getByTestId('toast-dismiss').count()) await page.getByTestId('toast-dismiss').first().click();
  await page.getByTestId('theme-toggle').click();
  await expect.poll(color).not.toBe(light);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
