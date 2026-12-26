/**
 * E2E: second round of user feedback, with the shipped example. A control of an SSP opens its catalog in the BSI viewer; back-matter leads
 * to documents of the workspace; the bootstrap assistant has two steps and fits every screen. BSI's files come from golden copies.
 * Decision IDs: ADR-0001, ADR-0008, ADR-0111. Covers TEST-FEEDBACK2-E2E-01.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');
const CATALOG = 'https://raw.githubusercontent.com/BSI-Bund/Stand-der-Technik-Bibliothek/main/control_layer/Grundschutz%2B%2B/Grundschutz%2B%2B-resolved_catalog.json';
const UPSTREAM: Record<string, string> = {
  'Grundschutz++-resolved_catalog.json': bsi('grundschutz-plusplus-community-institute-excerpt.json'),
  'target_object_categories.csv': bsi('target_object_categories.csv'),
};

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const body = UPSTREAM[decodeURIComponent(route.request().url()).split('/').pop()!];
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });
  await page.goto('/#/library');
  await useEnglishUi(page);
  await page.getByTestId('library-item').first().getByRole('button').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Grundschutz++' })).toBeVisible();
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
});

const viewerDocument = (href: string | null) => new URL(href!).searchParams.get('url');

test('a control of an SSP and the catalog open the document in the BSI viewer', async ({ page }) => {
  await page.goto('/#/ssps');
  await page.getByRole('link', { name: 'ISMS', exact: true }).click();
  await page.getByTestId('tab-control-implementation').click();
  // The SSP builds on a profile, the control comes from the catalog below it.
  expect(viewerDocument(await page.getByTestId('control-headline').first().getAttribute('href'))).toBe(CATALOG);
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-item').getByRole('link').first().click();
  await page.getByTestId('artifact-more-toggle').click();
  expect(viewerDocument(await page.getByTestId('catalog-viewer-link').getAttribute('href'))).toBe(CATALOG);
});

test('back-matter leads from the results to the plan and on to the SSP', async ({ page }) => {
  await page.goto('/#/assessment-results');
  await page.getByRole('link', { name: 'Ergebnisse — Domänen-Controller' }).click();
  await page.getByTestId('tab-back-matter').click();
  await page.getByTestId('back-matter-document').getByRole('link', { name: 'Prüfplan — Domänen-Controller' }).click();
  await expect(page.getByTestId('ap-detail')).toBeVisible();
  await page.getByTestId('tab-back-matter').click();
  await page.getByTestId('back-matter-document').getByRole('link', { name: 'Domänen-Controller' }).click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
});

test('the bootstrap assistant has two steps; "back" keeps what was typed, a reload starts again', async ({ page }) => {
  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
  await page.getByTestId('bootstrap-next').dblclick();
  await expect(page.getByTestId('bootstrap-generate')).toBeEnabled();
  await expect(page.getByTestId('bootstrap-rerun-dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2 })).toBeInViewport();
  await page.getByTestId('bootstrap-default-information-types').fill('Office documents');
  await page.goBack();
  await expect(page.getByTestId('bootstrap-catalog-select')).toBeVisible();
  await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByTestId('bootstrap-default-information-types')).toHaveValue('Office documents');
  for (const width of [390, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  // Roles wait at their source while one looks at another.
  await page.getByTestId('resp-suggest').click();
  await page.getByTestId('bootstrap-back').click();
  await page.getByTestId('bootstrap-methodology-nist').check();
  await expect(page.getByTestId('bootstrap-roles-note')).toHaveCount(0);
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await expect(page.getByTestId('bootstrap-roles-note')).toBeVisible();
  await page.getByTestId('bootstrap-next').click();
  await expect(page.locator('[data-practice="REA"]')).toContainText('Incident response');
  page.on('dialog', (dialog) => void dialog.accept()); // the browser asks before the reload
  await page.getByTestId('bootstrap-default-information-types').fill('');
  await page.reload();
  await expect(page.getByTestId('bootstrap-next')).toBeDisabled();
});
