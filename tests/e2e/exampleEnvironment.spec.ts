/**
 * E2E: "Load example environment" on #/assets — the shipped Community Institute Auckland workspace loads on an empty
 * workspace without any upload, also when BSI cannot be reached, and loading it again (merge) never duplicates.
 * Follows the E2E convention in docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0042 (feature ASST-002).
 * Covers TEST-ASSET-08.
 */
import { test, expect } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const EXAMPLE_ASSETS = 97;
const EXAMPLE_TYPES = 26;

test('loads the example environment on an empty workspace, then merging again adds no duplicates', async ({
  page,
}) => {
  // Assets and documents need no network; only the BSI library documents do (ADR-0081).
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());

  await page.goto('/#/assets');
  await useEnglishUi(page);
  await expect(page.getByTestId('assets-empty')).toBeVisible();

  const button = page.getByTestId('assets-load-example');
  await expect(button).toHaveText(/Load example environment/);
  await button.click();
  await expect(page.getByTestId('assets-example-dialog')).toHaveCount(0);
  await expect(page.getByTestId('assets-count')).toHaveText(
    `${EXAMPLE_ASSETS} assets, ${EXAMPLE_TYPES} asset types`,
  );
  await expect(page.getByTestId('tab-list')).toHaveText(`Assets (${EXAMPLE_ASSETS})`);

  await expect(page.getByTestId('environment-retry')).toBeVisible({ timeout: 15000 });
  await page.getByTestId('tab-load').click();
  await button.click();
  await expect(page.getByTestId('assets-example-dialog')).toBeVisible();
  await page.getByTestId('assets-example-merge').click();
  await expect(page.getByTestId('assets-example-dialog')).toHaveCount(0);
  await expect(page.getByTestId('toast').filter({ hasText: 'merged' })).toContainText(
    `0 assets and 0 asset types added; ${EXAMPLE_ASSETS} assets were already present`,
  );
  await page.getByTestId('tab-list').click();
  await expect(page.getByTestId('assets-count')).toHaveText(
    `${EXAMPLE_ASSETS} assets, ${EXAMPLE_TYPES} asset types`,
  );
  await expect(page.getByTestId('tab-list')).toHaveText(`Assets (${EXAMPLE_ASSETS})`);

  // Persisted, not just in memory.
  await page.reload();
  await expect(page.getByTestId('tab-list')).toHaveText(`Assets (${EXAMPLE_ASSETS})`);
});
