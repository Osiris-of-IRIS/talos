/**
 * E2E: "Load example environment" on #/assets — the shipped RecPlast workspace loads on an empty
 * workspace without any upload or network, and loading it again (merge) never duplicates.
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
  // No upstream request is needed: fail loudly if the feature ever reaches for the network.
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
  await expect(page.getByTestId('assets-row')).toHaveCount(EXAMPLE_ASSETS);

  await button.click();
  await expect(page.getByTestId('assets-example-dialog')).toBeVisible();
  await page.getByTestId('assets-example-merge').click();
  await expect(page.getByTestId('assets-example-dialog')).toHaveCount(0);
  await expect(page.getByTestId('toast').filter({ hasText: 'merged' })).toContainText(
    `0 assets and 0 asset types added; ${EXAMPLE_ASSETS} assets were already present`,
  );
  await expect(page.getByTestId('assets-count')).toHaveText(
    `${EXAMPLE_ASSETS} assets, ${EXAMPLE_TYPES} asset types`,
  );
  await expect(page.getByTestId('assets-row')).toHaveCount(EXAMPLE_ASSETS);

  // Persisted, not just in memory.
  await page.reload();
  await expect(page.getByTestId('assets-row')).toHaveCount(EXAMPLE_ASSETS);
});
