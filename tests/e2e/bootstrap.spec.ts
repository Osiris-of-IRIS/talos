/**
 * E2E: SSP-bootstrap assistant major flow — prerequisite gating, asset-list upload, catalog
 * upload, generate SSPs, idempotent re-run (asks first: update / recreate, ADR-0053), BSI-style
 * baseline profiles. Follows the E2E convention in docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0026, ADR-0053, ADR-0108 (feature ASST-002).
 * Covers TEST-ASST-03, TEST-BOOTSTRAP-10, TEST-CATDEC-E2E-01.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';
import { TARGET_OBJECT_CATEGORIES_URL } from '../../src/config';

const assetTypesCsv = fileURLToPath(
  new URL('../data/golden/community-institute/asset_types.csv', import.meta.url),
);
const assetsCsv = fileURLToPath(new URL('../data/golden/community-institute/assets.csv', import.meta.url));
const mappingsCsv = fileURLToPath(new URL('../data/golden/community-institute/mappings.csv', import.meta.url));
const catalogFixture = fileURLToPath(
  new URL('../data/catalog-target-object-categories.json', import.meta.url),
);
// NIST-style picks a profile (ADR-0053 §2): include-all over the catalog fixture above.
const profileFixture = fileURLToPath(
  new URL('../data/profile-bootstrap-baseline.json', import.meta.url),
);

// Real BSI rows for the categories the golden community-institute mappings reference (client-pc -> IT-Systeme,
// laptop -> Mobile Endgeräte, server -> Hostsysteme, all Typ="IT-Systeme"; titles as on BSI main
// @ c3f3785, ADR-0039). Mocked so generation is deterministic
// and doesn't depend on live network access in CI — same reasoning PLAT-002 documents for why the
// BSI-library e2e stays offline-fixture-based rather than hitting the real network.
const TARGET_OBJECT_CATEGORIES_CSV =
  'Zielobjekt,Definition,Typ,Kategorie,Synonyme,ChildOfUUID,UUID\n' +
  'IT-Systeme,"Eigenständige informationstechnische Systeme.",IT-Systeme,Technisch,,,427da6dd-d744-4b2b-88b7-f0a695f21e14\n' +
  'Mobile Endgeräte,"Mobile IT-Systeme.",IT-Systeme,Technisch,,427da6dd-d744-4b2b-88b7-f0a695f21e14,837781a4-7b47-4695-9545-a3310eac7a66\n' +
  'Hostsysteme,"Serversysteme.",IT-Systeme,Technisch,Server,427da6dd-d744-4b2b-88b7-f0a695f21e14,19c946fc-e991-44ee-87c5-7bbe5d5aaf55\n';

async function mockTargetObjectCategories(page: Page): Promise<void> {
  await page.route(TARGET_OBJECT_CATEGORIES_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/csv', body: TARGET_OBJECT_CATEGORIES_CSV }),
  );
}

test('bootstrap assistant is gated on the landing page until an asset list is uploaded', async ({
  page,
}) => {
  await page.goto('/');
  await useEnglishUi(page);
  await expect(page.getByTestId('home-action-disabled')).toContainText('Set up many systems');

  // Scoped to <main>: the persistent sidebar (ADR-0029) also links here, by the same text.
  await page.locator('main').getByRole('link', { name: /^Assets/ }).click();
  await expect(page.getByTestId('assets-empty')).toBeVisible();
  await page.getByTestId('assets-upload-types').setInputFiles(assetTypesCsv);
  await page.getByTestId('assets-upload-assets').setInputFiles(assetsCsv);
  await page.getByTestId('assets-upload-mappings').setInputFiles(mappingsCsv);
  await page.getByTestId('assets-upload-submit').click();
  await expect(page.getByTestId('assets-count')).toBeVisible();

  await page.goto('/');
  await useEnglishUi(page);
  // Scoped to <main>: the persistent sidebar (ADR-0029) also links here once assets exist.
  await expect(
    page.locator('main').getByRole('link', { name: /^Set up many systems/ }),
  ).toBeVisible();
});

test('generates SSPs (NIST-style) from the uploaded asset list, then updates in place on re-run', async ({
  page,
}) => {
  await mockTargetObjectCategories(page);

  // Prerequisites: asset list + a catalog.
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-upload-types').setInputFiles(assetTypesCsv);
  await page.getByTestId('assets-upload-assets').setInputFiles(assetsCsv);
  await page.getByTestId('assets-upload-mappings').setInputFiles(mappingsCsv);
  await page.getByTestId('assets-upload-submit').click();
  await expect(page.getByTestId('assets-count')).toBeVisible();

  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(catalogFixture);
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(profileFixture);
  await expect(page.getByTestId('profile-item')).toHaveCount(1);

  await page.goto('/#/bootstrap');
  // NIST-style is the default methodology; it picks a profile.
  await page
    .getByTestId('bootstrap-profile-select')
    .selectOption({ label: 'Kernel excerpt (all controls)' });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  await expect(page.getByTestId('bootstrap-result')).toContainText('SSP(s) created', {
    timeout: 30_000,
  });

  const firstResult = await page.getByTestId('bootstrap-result').textContent();
  const firstCreatedCount = Number(firstResult?.match(/(\d+) SSP\(s\) created/)?.[1]);
  expect(firstCreatedCount).toBeGreaterThan(0);

  await page.getByRole('link', { name: 'View SSPs' }).click();
  await expect(page).toHaveURL(/#\/ssps/);
  // Auto-waiting count (a bare .count() raced the list's IndexedDB load).
  await expect(page.getByTestId('ssp-item')).toHaveCount(firstCreatedCount);
  const sspCountAfterFirstRun = firstCreatedCount;

  // Regression: every generated SSP must have a non-empty, clickable title (metadata.title was
  // once left blank by the generator, making the list-page link invisible/unclickable).
  const firstItemLink = page.getByTestId('ssp-item').first().getByRole('link');
  await expect(firstItemLink).not.toHaveText('');
  await firstItemLink.click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await page.goBack();

  // Re-run: idempotent — updates, not duplicates.
  await page.goto('/#/bootstrap');
  await page
    .getByTestId('bootstrap-profile-select')
    .selectOption({ label: 'Kernel excerpt (all controls)' });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  // Existing SSPs: the assistant asks first (ADR-0053 §3).
  await expect(page.getByTestId('bootstrap-rerun-dialog')).toBeVisible();
  await page.getByTestId('bootstrap-rerun-update').click();
  await expect(page.getByTestId('bootstrap-result')).toContainText(`0 SSP(s) created`, {
    timeout: 30_000,
  });

  await page.goto('/#/ssps');
  await expect(page.getByTestId('ssp-item')).toHaveCount(sspCountAfterFirstRun);
});

test('BSI-style generates baseline profiles; a re-run with "update" keeps a hand-entered status', async ({
  page,
}) => {
  await mockTargetObjectCategories(page);
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-upload-types').setInputFiles(assetTypesCsv);
  await page.getByTestId('assets-upload-assets').setInputFiles(assetsCsv);
  await page.getByTestId('assets-upload-mappings').setInputFiles(mappingsCsv);
  await page.getByTestId('assets-upload-submit').click();
  await expect(page.getByTestId('assets-count')).toBeVisible();

  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(catalogFixture);
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page
    .getByTestId('bootstrap-catalog-select')
    .selectOption({ label: 'BSI Kernel (target-object-category excerpt)' });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  await expect(page.getByTestId('bootstrap-result')).toContainText('profile(s) created', {
    timeout: 30_000,
  });

  // The SSP groups: top categories with the asset types within (ADR-0087).
  await expect(page.getByTestId('bootstrap-result')).toContainText('SSP group(s) created');
  await page.goto('/#/ssp-groups');
  await expect(page.getByTestId('ssp-group-row').first()).toBeVisible();
  await page.getByTestId('ssp-groups-open-all').click(); // the tree is closed (ADR-0106)
  const groupCount = await page.getByTestId('ssp-group-row').count();
  expect(await page.getByTestId('ssp-group-row').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.title))).toContain('IT-Systeme');

  // The generated profiles are ordinary workspace profiles.
  await page.goto('/#/profiles');
  await expect(page.getByTestId('profile-item').first()).toBeVisible();
  const profileCount = await page.getByTestId('profile-item').count();
  expect(profileCount).toBeGreaterThan(0);

  // Hand-enter a remark into the stored ISMS SSP's first requirement (stands in for the editor).
  const marked = await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const req = indexedDB.open('talos');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const store = db.transaction('ssps', 'readwrite').objectStore('ssps');
    const all: {
      artifact: {
        systemCharacteristics: { systemName: string };
        controlImplementation: {
          implementedRequirements: { controlId: string; remarks?: string }[];
        };
      };
    }[] = await new Promise((resolve) => {
      const r = store.getAll();
      r.onsuccess = () => resolve(r.result);
    });
    const isms = all.find((rec) => rec.artifact.systemCharacteristics.systemName === 'ISMS')!;
    const ir = isms.artifact.controlImplementation.implementedRequirements[0]!;
    ir.remarks = 'Hand-entered remark';
    await new Promise((resolve) => {
      const r = store.put(isms);
      r.onsuccess = resolve;
    });
    return ir.controlId;
  });

  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page
    .getByTestId('bootstrap-catalog-select')
    .selectOption({ label: 'BSI Kernel (target-object-category excerpt)' });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  await expect(page.getByTestId('bootstrap-rerun-dialog')).toBeVisible();
  await page.getByTestId('bootstrap-rerun-update').click();
  await expect(page.getByTestId('bootstrap-result')).toContainText('0 SSP(s) created', {
    timeout: 30_000,
  });

  await expect(page.getByTestId('bootstrap-result')).not.toContainText('group(s) created');

  await page.goto('/#/ssp-groups');
  await page.getByTestId('ssp-groups-open-all').click();
  await expect(page.getByTestId('ssp-group-row')).toHaveCount(groupCount);
  await page.goto('/#/profiles');
  await expect(page.getByTestId('profile-item')).toHaveCount(profileCount);

  const remark = await page.evaluate(async (controlId) => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const req = indexedDB.open('talos');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const all: {
      artifact: {
        systemCharacteristics: { systemName: string };
        controlImplementation: {
          implementedRequirements: { controlId: string; remarks?: string }[];
        };
      };
    }[] = await new Promise((resolve) => {
      const r = db.transaction('ssps').objectStore('ssps').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    const isms = all.find((rec) => rec.artifact.systemCharacteristics.systemName === 'ISMS')!;
    return isms.artifact.controlImplementation.implementedRequirements.find(
      (r) => r.controlId === controlId,
    )?.remarks;
  }, marked);
  expect(remark).toBe('Hand-entered remark');
});

test('why a category does not apply is asked once; information gets an SSP of its own (ADR-0108)', async ({ page }) => {
  const rows = TARGET_OBJECT_CATEGORIES_CSV + 'Anwendungen,"x",Anwendungen,Technisch,,,7e41ecf5-1831-4691-ad0c-4fc7bbc1b871\nInformationen,"x",Informationen,-,,,5a5eceda-172c-4500-a19d-956dbb5de4a4\nDaten,"x",Informationen,-,,5a5eceda-172c-4500-a19d-956dbb5de4a4,69d48234-d4c2-463d-9b76-c3a1580edd85\n';
  await page.route(TARGET_OBJECT_CATEGORIES_URL, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: rows }));
  const catalog = JSON.parse(readFileSync(catalogFixture, 'utf-8')) as { catalog: { groups?: unknown[]; controls?: unknown[] } };
  catalog.catalog.controls = [...(catalog.catalog.controls ?? []), { id: 'ASST.9.1', title: 'Backup', props: [{ name: 'target_object_categories', value: 'Daten' }], parts: [{ id: 'ASST.9.1_stm', name: 'statement', prose: 'SOLLTE Daten sichern.' }] }];
  await page.goto('/#/assets');
  await useEnglishUi(page);
  // Only the clients: nothing in the list is an application.
  const [head, ...assets] = readFileSync(assetsCsv, 'utf-8').split('\n');
  await page.getByTestId('assets-upload-types').setInputFiles(assetTypesCsv);
  await page.getByTestId('assets-upload-assets').setInputFiles({ name: 'assets.csv', mimeType: 'text/csv', buffer: Buffer.from([head, ...assets.filter((l) => l.startsWith('C00'))].join('\n')) });
  await page.getByTestId('assets-upload-mappings').setInputFiles(mappingsCsv);
  await page.getByTestId('assets-upload-submit').click();
  await expect(page.getByTestId('assets-count')).toBeVisible();
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles({ name: 'catalog.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(catalog)) });
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  const generate = async () => {
    await page.goto('/#/bootstrap');
    await page.getByTestId('bootstrap-methodology-bsi').check();
    await page.getByTestId('bootstrap-catalog-select').selectOption({ label: 'BSI Kernel (target-object-category excerpt)' });
    await page.getByTestId('bootstrap-next').click();
    await page.getByTestId('bootstrap-generate').click();
  };
  await generate();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('bootstrap-uncovered')).toContainText('Anwendungen', { timeout: 30_000 });
  await expect(dialog.getByTestId('bootstrap-uncovered')).not.toContainText('Daten');
  await dialog.getByRole('checkbox', { name: /^Anwendungen/ }).check();
  await dialog.getByTestId('category-reason').fill('Our applications are run by the parent company.');
  await dialog.getByTestId('category-save').click();
  await expect(dialog.getByTestId('category-decided')).toContainText('Does not apply (1)');

  await dialog.getByTestId('category-decided').locator('> summary').click();
  await dialog.getByRole('link', { name: 'Change in the SSP of the ISMS' }).click();
  await expect(page.getByTestId('ssp-category-decisions')).toContainText('Our applications are run by the parent company.');

  await generate();
  await page.getByTestId('bootstrap-rerun-recreate').click();
  await expect(dialog.getByTestId('category-decided')).toContainText('Does not apply (1)', { timeout: 30_000 });
  await expect(dialog.getByRole('checkbox', { name: /^Anwendungen/ })).toHaveCount(0);

  await page.goto('/#/ssps');
  await page.getByTestId('ssp-item').filter({ hasText: 'Informationen und Daten' }).getByRole('link').first().click();
  await page.getByRole('tab', { name: /Control implementation/ }).click();
  await expect(page.getByTestId('ssp-detail')).toContainText('Backup');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
