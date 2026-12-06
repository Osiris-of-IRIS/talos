/**
 * Grundschutz modeling of the shipped example workspace (ADR-0042, PO answer 2026-12-05: the
 * internal network, the internet connection and the staff must be "used on Grundschutz modeling").
 * Runs BSI-style generation offline over the shipped example, the BSI hierarchy snapshot and a
 * verbatim excerpt of the Grundschutz++ user catalog (tests/data/bsi/, both @ c3f3785): every one
 * of the 97 assets gets an SSP; N901, N902 and U001 get the GS++ controls of their categories
 * (incl. ancestors); desktop PCs get no "Mobile Endgeräte" controls.
 * Decision IDs: ADR-0001, ADR-0026, ADR-0039, ADR-0042.
 * Covers TEST-BOOTSTRAP-04.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { ISMS_CORRELATION_KEY, assetCorrelationKey } from '@/features/bootstrap/bootstrapProvenance';
import { parseAssetWorkspaceJson } from '@/models/asset';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import type { Catalog } from '@/models/catalog';
import excerptDoc from '../data/bsi/grundschutz-plusplus-excerpt.json';

const read = (rel: string) => readFileSync(join(__dirname, rel), 'utf-8');
const example = parseAssetWorkspaceJson(read('../../src/data/examples/recplast-asset-workspace.json'));
const categoryRows = parseTargetObjectCategoriesCsv(read('../data/bsi/target_object_categories.csv'));
const catalog = excerptDoc.catalog as unknown as Catalog;

const { plans, warnings } = generateBsi({
  assets: example.assets,
  assetTypes: example.assetTypes,
  categoryRows,
  catalog,
  ismsSystemName: 'ISMS',
});

function controlsOf(assetId: string): string[] {
  const plan = plans.find((p) => p.correlationKey === assetCorrelationKey(assetId));
  expect(plan, `plan for ${assetId}`).toBeDefined();
  return plan!.controlImplementation.implementedRequirements.map((r) => r.controlId).sort();
}

describe('BSI-style modeling of the shipped example (TEST-BOOTSTRAP-04)', () => {
  it('generates one SSP per asset (97) plus the ISMS SSP, without warnings', () => {
    expect(warnings).toEqual([]);
    expect(plans).toHaveLength(98);
    expect(plans.filter((p) => p.correlationKey === ISMS_CORRELATION_KEY)).toHaveLength(1);
  });

  it('N901 Internes Netz gets the controls of "Interne Netzsegmente" and its parent "Netze"', () => {
    expect(controlsOf('N901')).toEqual(['ARCH.4.1', 'ARCH.4.1.1', 'ASST.2.2.1', 'GEB.6.3']);
  });

  it('N902 Internetanschluss gets the controls of "Externe Netzanschlüsse" and its parent "Netze"', () => {
    expect(controlsOf('N902')).toEqual(['ARCH.5.1.5', 'ARCH.5.1.6', 'ASST.2.2.1', 'GEB.6.3']);
  });

  it('U001 Mitarbeitende gets the controls of "Mitarbeitende" and its parent "Nutzende"', () => {
    expect(controlsOf('U001')).toEqual(['ASST.3.1', 'ASST.3.1.1', 'ASST.5.6', 'PERS.3.1', 'SENS.7.12', 'SENS.7.13']);
  });

  it('desktop PCs get the IT-Systeme controls but none tagged "Mobile Endgeräte"; laptops do', () => {
    expect(controlsOf('C001')).toEqual(['ASST.2.3.1', 'ASST.3.4']);
    expect(controlsOf('L001')).toEqual(['ASST.2.3.1', 'ASST.3.4', 'SENS.7.12', 'SENS.7.13']);
  });
});
