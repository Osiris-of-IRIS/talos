/**
 * E2E: notifications are switched on, the browser is asked, and a new release is told once and shown on the page (ADR-0090).
 * Decision IDs: ADR-0001, ADR-0090. Covers TEST-NOTIFY-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test('a new release is told once', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    const told: string[] = [];
    Object.assign(window, { told });
    class Recorder {
      static permission = 'granted';
      static requestPermission = async () => 'granted';
      constructor(title: string) {
        told.push(title);
      }
    }
    Object.defineProperty(window, 'Notification', { value: Recorder });
  });
  const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told);
  await page.goto('/#/settings');
  await useEnglishUi(page);
  // What the server really answers: the running version, so nothing is new.
  expect(await page.evaluate(async () => Object.keys(await (await fetch('/talos/version.json')).json()))).toEqual(['version']);
  // The first look follows the switch. It has to be over before the server tells of a new release, or this page is the one told.
  const firstLook = page.waitForResponse('**/version.json');
  await page.getByTestId('settings-notify-updates').check();
  await firstLook;
  await expect(page.getByTestId('settings-notify-updates')).toBeChecked();
  expect(await told()).toEqual(['Notifications are on']);
  await expect(page.getByTestId('update-notice')).toHaveCount(0);

  await page.route('**/version.json', (r) => r.fulfill({ json: { version: '99.0.0' } }));
  await page.reload();
  await expect(page.getByTestId('update-notice')).toContainText('99.0.0');
  await expect.poll(told).toEqual(['TALOS 99.0.0 is available']);
  await page.reload();
  await expect(page.getByTestId('update-notice')).toContainText('99.0.0');
  expect(await told()).toEqual([]);
});
