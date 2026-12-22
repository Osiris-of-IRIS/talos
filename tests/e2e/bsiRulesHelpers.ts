/** The BSI rule schema is loaded live (ADR-0061); specs that import BSI files serve or block it, so they
 * never depend on BSI's current file. */
import type { Page } from '@playwright/test';
import { BSI_OVERLAY_URL } from '../../src/config';

export async function serveBsiRules(page: Page, schema: unknown): Promise<void> {
  await page.route(BSI_OVERLAY_URL, (route) => route.fulfill({ status: 200, contentType: 'text/plain', body: JSON.stringify(schema) }));
}

/** TALOS then uses its bundled copy. */
export async function blockBsiRules(page: Page): Promise<void> {
  await page.route(BSI_OVERLAY_URL, (route) => route.abort());
}
