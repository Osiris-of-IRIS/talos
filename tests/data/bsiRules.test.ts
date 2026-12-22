/**
 * BSI rules check on import (ADR-0061): which files are checked, the overlay's findings with BSI's own
 * messages, agreement with Ajv, live overlay with the bundled copy as fallback, and what is stored.
 * Decision IDs: ADR-0061, ADR-0039, ADR-0001. Covers TEST-BSIRULES-01, TEST-BSIRULES-02.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { _resetBsiRulesForTests, checkBsiRules, getBsiRulesStats } from '@/data/bsiRules';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalDocument } from '@/models/envelope';
import { isBsiNamespace, usesBsiProperties, type BsiFinding } from '@/models/bsiFindings';
import { logger } from '@/shared/logger';
import { BSI_OVERLAY_URL } from '@/config';
import overlay from '../../schemas/bsi/bsi_oscal_overlay_schema.json';
import excerpt from './bsi/grundschutz-plusplus-excerpt.json';
import kernel from './bsi/kernel-labelled-excerpt.json';

const DIR = join(__dirname, 'bsi-rules');
const fixture = (name: string) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8')) as Record<string, unknown>;
const ok = (doc: unknown) => vi.fn(async () => ({ ok: true, status: 200, json: async () => doc }) as Response);
const live = { fetch: ok(overlay) as unknown as typeof fetch };
const offline = { fetch: vi.fn(async () => Promise.reject(new Error('network down'))) as unknown as typeof fetch };
const at = (findings: BsiFinding[], pointer: string) => findings.filter((f) => f.pointer === pointer);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetBsiRulesForTests();
});
afterEach(() => vi.restoreAllMocks());

describe('which files are checked (TEST-BSIRULES-01)', () => {
  it.each([
    ['https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces', true],
    ['https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces/tags.csv', true],
    ['https://github.com/Stand-der-Technik/Bibliothek/blob/main/Dokumentation/namespaces/', true],
    ['https://bsi.bund.de/ns/sdt', true],
    ['https://bsi.bund.de/custom', true],
    ['https://bsi.bund.de.example.org/ns', false],
    ['http://csrc.nist.gov/ns/oscal', false],
    ['https://osiris-of-iris.github.io/talos/ns', false],
    [undefined, false],
  ])('%s is a BSI namespace: %s', (ns, expected) => {
    expect(isBsiNamespace(ns)).toBe(expected);
  });

  it('a file counts when a property anywhere has a BSI namespace, not for a BSI-like name alone', () => {
    expect(usesBsiProperties(fixture('catalog-clean'))).toBe(true);
    expect(usesBsiProperties({ catalog: { controls: [{ props: [{ name: 'scope', value: 'x' }] }] } })).toBe(false);
    // Only properties count, not text that mentions the namespace.
    expect(usesBsiProperties({ catalog: { metadata: { remarks: 'x', ns: 'https://bsi.bund.de/ns/sdt' } } })).toBe(false);
  });

  it('an upload without BSI properties is not checked; a library file always is', async () => {
    const plain = { catalog: { metadata: { 'last-modified': '2026-12-18T06:14:13.5Z' } } };
    expect(await checkBsiRules(plain, {}, live)).toEqual({ status: 'not-applicable' });
    const lib = await checkBsiRules(plain, { fromLibrary: true }, live);
    expect(lib.status === 'checked' && lib.check.findings).toHaveLength(1);
  });

  it('models the overlay has no rules for are not reported as checked', async () => {
    const ssp = { 'system-security-plan': { metadata: { props: [{ name: 'x', ns: 'https://bsi.bund.de/ns/sdt', value: 'y' }] } } };
    expect(await checkBsiRules(ssp, {}, live)).toEqual({ status: 'not-applicable' });
  });
});

describe('findings (TEST-BSIRULES-01)', () => {
  async function findingsOf(doc: unknown): Promise<BsiFinding[]> {
    const r = await checkBsiRules(doc, { fromLibrary: true }, live);
    if (r.status !== 'checked') throw new Error(r.status);
    return r.check.findings;
  }

  it('reports each problem once, at its field, in BSI’s words with the names filled in', async () => {
    const f = await findingsOf(fixture('component-definition-findings'));
    const md = '/component-definition/metadata';
    expect(at(f, `${md}/last-modified`)).toEqual([
      expect.objectContaining({
        kind: 'format',
        message: expect.stringContaining('whole seconds and a Z suffix'),
        value: '2026-12-18T06:14:13.296103+00:00',
      }),
    ]);
    expect(at(f, `${md}/props/1/name`)).toEqual([
      expect.objectContaining({ kind: 'property', message: expect.stringContaining("Property 'made-up-name' is not a registered") }),
    ]);
    // ADR-0061 §4: TALOS's own language namespace is reported like any other (PO: do not hide it).
    expect(at(f, `${md}/props/2/ns`)).toEqual([
      expect.objectContaining({ kind: 'namespace', message: expect.stringContaining("not 'https://osiris-of-iris.github.io/talos/ns'") }),
    ]);
    expect(at(f, `${md}/props/3`)).toEqual([
      expect.objectContaining({ kind: 'namespace', message: expect.stringContaining("Property 'sec_level' takes its value from a vocabulary") }),
    ]);
    expect(at(f, md)).toEqual([expect.objectContaining({ kind: 'missing', message: expect.stringContaining('need metadata.remarks') })]);
    const c = '/component-definition/components';
    expect(at(f, `${c}/0`)).toEqual([expect.objectContaining({ kind: 'missing', message: 'Every component needs at least one control-implementation.' })]);
    expect(at(f, `${c}/1/props/0/name`)).toEqual([expect.objectContaining({ kind: 'property' })]);
    expect(at(f, `${c}/1/control-implementations/0/props/0`)).toEqual([expect.objectContaining({ kind: 'property' })]);
    expect(at(f, `${c}/1/control-implementations/0/implemented-requirements/0/description`)).toHaveLength(1);
    expect(f).toHaveLength(9);
    expect(f.every((x) => !/\{(ns|name)\}/.test(x.message))).toBe(true);
    expect(f[0]!.path.length).toBeGreaterThan(0);
  });

  it('a versioned OSCAL namespace is a namespace finding', async () => {
    const f = await findingsOf(fixture('catalog-invented-namespace'));
    expect(f).toEqual([
      expect.objectContaining({ kind: 'namespace', pointer: '/catalog/metadata/props/1', message: expect.stringContaining("'http://csrc.nist.gov/ns/oscal/1.0' is not an OSCAL namespace") }),
    ]);
  });

  it('agrees with Ajv on every fixture: same verdict, and a finding at or above every Ajv error', async () => {
    const validate = new Ajv({ strict: false, allErrors: true }).compile(overlay);
    const docs = [...readdirSync(DIR).map((n) => fixture(n.replace('.json', ''))), excerpt, kernel];
    let invalid = 0;
    for (const doc of docs) {
      const valid = validate(doc);
      const f = await findingsOf(doc);
      expect(f.length === 0).toBe(valid);
      if (!valid) invalid++;
      for (const e of validate.errors ?? []) {
        if (['if', 'allOf', 'anyOf'].includes(e.keyword)) continue;
        expect(f.some((x) => e.instancePath === x.pointer || e.instancePath.startsWith(`${x.pointer}/`)), e.instancePath).toBe(true);
      }
    }
    expect(invalid).toBe(3);
  });

  it('a rule without a BSI message still gives a readable finding', async () => {
    const own = { ...overlay, $id: 'urn:bsi:sdt:oscal-overlay:9.9.9', allOf: [], properties: { catalog: { properties: { uuid: { minLength: 99 } } } } };
    const r = await checkBsiRules({ catalog: { uuid: 'x' } }, { fromLibrary: true }, { fetch: ok(own) as unknown as typeof fetch });
    if (r.status !== 'checked') throw new Error(r.status);
    expect(r.check).toMatchObject({ overlayVersion: '9.9.9', findings: [{ pointer: '/catalog/uuid', kind: 'format' }] });
    expect(r.check.findings[0]!.message).not.toBe('');
  });

  it('alternatives without a BSI message are one finding, not one per alternative', async () => {
    const own = { ...overlay, allOf: [], properties: { catalog: { properties: { uuid: { anyOf: [{ const: 'a' }, { const: 'b' }] } } } } };
    const r = await checkBsiRules({ catalog: { uuid: 'x' } }, { fromLibrary: true }, { fetch: ok(own) as unknown as typeof fetch });
    expect(r.status === 'checked' && r.check.findings).toHaveLength(1);
  });

  it('5,000 broken properties are checked in well under two seconds', async () => {
    const props = Array.from({ length: 5000 }, (_, i) => ({ name: `bad-${i}`, ns: 'https://bsi.bund.de/ns/sdt', value: 'x' }));
    const doc = { catalog: { metadata: { props } } };
    await findingsOf(doc); // load the overlay and the validator first
    const t0 = performance.now();
    expect(await findingsOf(doc)).toHaveLength(5000);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('live overlay with a bundled fallback (TEST-BSIRULES-02)', () => {
  const doc = fixture('profile-timestamp');

  it('uses the live file, fetched once per session', async () => {
    const fetch = ok(overlay);
    const deps = { fetch: fetch as unknown as typeof globalThis.fetch };
    const a = await checkBsiRules(doc, {}, deps);
    await checkBsiRules(doc, {}, deps);
    expect(a).toMatchObject({ status: 'checked', check: { overlayVersion: '1.5.0', overlaySource: 'live' } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(BSI_OVERLAY_URL, expect.anything());
  });

  it.each([
    ['unreachable', offline],
    ['not an overlay', { fetch: ok({ hello: 'world' }) as unknown as typeof fetch }],
    ['another schema draft', { fetch: ok({ ...overlay, $schema: 'https://json-schema.org/draft/2020-12/schema' }) as unknown as typeof fetch }],
    ['a broken reference', { fetch: ok({ ...overlay, definitions: {} }) as unknown as typeof fetch }],
  ])('%s → the bundled copy, logged, same findings', async (_name, deps) => {
    const warn = vi.spyOn(logger, 'warn');
    const r = await checkBsiRules(doc, {}, deps);
    expect(r).toMatchObject({ status: 'checked', check: { overlayVersion: '1.5.0', overlaySource: 'bundled' } });
    expect(r.status === 'checked' && r.check.findings).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.any(String), expect.arrayContaining(['ADR-0061']), expect.anything());
    expect(getBsiRulesStats()).toMatchObject({ checks: 1, bundledUsed: 1, withFindings: 1 });
  });

  it('tries the live file again after a fallback', async () => {
    await checkBsiRules(doc, {}, offline);
    expect(await checkBsiRules(doc, {}, live)).toMatchObject({ check: { overlaySource: 'live' } });
  });
});

describe('import (TEST-BSIRULES-02)', () => {
  const repo = () => ArtifactRepository.forType('profile');
  const run = (document: Record<string, unknown>, choice: 'update' | 'cancel' = 'update') =>
    importWithIdentity(
      { type: 'profile', artifact: parseOscalDocument(document).artifact, origin: 'imported', source: 'upload', document },
      async () => choice,
    );

  it('stores the findings on the record without a new revision; the import does not wait for the check', async () => {
    const result = await run(fixture('profile-timestamp'));
    const before = await repo().get(result.uuid!);
    const outcome = await result.bsiRules;
    const record = await repo().get(result.uuid!);
    expect(outcome).toMatchObject({ status: 'checked' });
    expect(record!.bsiCheck!.findings).toHaveLength(1);
    expect(record!.updatedAt).toBe(before!.updatedAt);
  });

  it('an edit in TALOS keeps them (they describe the file as imported); a new version replaces them', async () => {
    const doc = fixture('profile-timestamp');
    const { uuid, bsiRules } = await run(doc);
    await bsiRules;
    const record = (await repo().get(uuid!))!;
    await repo().update(uuid!, record.artifact);
    expect((await repo().get(uuid!))!.bsiCheck!.findings).toHaveLength(1);

    const v2 = structuredClone(doc) as { profile: { metadata: Record<string, string> } };
    v2.profile.metadata.version = '2.0.0';
    v2.profile.metadata['last-modified'] = '2026-12-20T00:00:00Z';
    await (await run(v2)).bsiRules;
    expect((await repo().get(uuid!))!.bsiCheck!.findings).toEqual([]);
  });

  it('a new version without BSI properties leaves no stale findings', async () => {
    const doc = fixture('profile-timestamp');
    const first = await run(doc);
    await first.bsiRules;
    const v2 = structuredClone(doc) as { profile: { metadata: Record<string, unknown> } };
    v2.profile.metadata.version = '2.0.0';
    delete v2.profile.metadata.props;
    await (await run(v2)).bsiRules;
    expect((await repo().get(first.uuid!))!.bsiCheck).toBeUndefined();
  });

  it('a check that ends after the record was replaced is dropped', async () => {
    const { uuid, bsiRules } = await run(fixture('profile-timestamp'));
    await bsiRules;
    const record = (await repo().get(uuid!))!;
    await repo().setBsiCheck(uuid!, '2020-01-01T00:00:00Z', { ...record.bsiCheck!, findings: [] });
    expect((await repo().get(uuid!))!.bsiCheck!.findings).toHaveLength(1);
  });

  it('nothing is checked when nothing is written, and a deleted record is not brought back', async () => {
    const doc = fixture('profile-timestamp');
    const first = await run(doc);
    await repo().delete(first.uuid!);
    await first.bsiRules;
    expect(await repo().count()).toBe(0);
    await (await run(doc)).bsiRules;
    expect((await run(doc)).bsiRules).toBeUndefined();
  });
});
