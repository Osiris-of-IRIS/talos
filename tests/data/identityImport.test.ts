/**
 * Identity-aware import and adopt (ADR-0043) against IndexedDB: upload and library adopt leave one
 * record per document; same version → kept, nothing written; other version → asks, update in place
 * keeps the record uuid (references keep resolving), keep both adds a record; conflicting matches
 * never update; a TALOS document-id is added when a document has none, keeps the export
 * schema-valid and survives export → re-import; identity is per artifact type; structured logs with
 * decision_ids and per-outcome counters.
 * Covers TEST-IDENT-02.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalDocument } from '@/models/envelope';
import { serializeArtifact } from '@/data/fileIo';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import { resolveProfileImportSource } from '@/data/profileImportResolution';
import { logger } from '@/shared/logger';
import { TALOS_DOCUMENT_ID_SCHEME } from '@/models/artifactIdentity';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import {
  _resetIdentityImportStatsForTests,
  getIdentityImportStats,
  importWithIdentity,
  type IdentityChoice,
  type IdentityPrompt,
} from '@/data/identityImport';

const DIR = join(__dirname, 'identity');
const text = (name: string) => readFileSync(join(DIR, name), 'utf8');
function doc<T = OscalArtifact>(name: string): { type: OscalArtifactType; artifact: T } {
  return parseOscalDocument<T>(JSON.parse(text(name)));
}

function upload(name: string, resolve?: (p: IdentityPrompt) => Promise<IdentityChoice>) {
  const { type, artifact } = doc(name);
  return importWithIdentity({ type, artifact, origin: 'imported', source: 'upload' }, resolve);
}

const PATH = 'control_layer/Identity/Identity-Alpha-resolved_catalog.json';
function adopt(
  name: string,
  resolve?: (p: IdentityPrompt) => Promise<IdentityChoice>,
  libraryPath = PATH,
) {
  const { type, artifact } = doc(name);
  return importWithIdentity(
    { type, artifact, origin: 'user', source: 'library', libraryPath },
    resolve,
  );
}

const catalogs = () => ArtifactRepository.forType<Catalog>('catalog').getAll();
const always = (choice: IdentityChoice) =>
  vi.fn<(prompt: IdentityPrompt) => Promise<IdentityChoice>>(async () => choice);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetIdentityImportStatsForTests();
});

describe('upload (createArtifactStore path)', () => {
  it('the same file twice leaves one record and reports already-loaded without asking', async () => {
    const resolve = always('update');
    const first = await upload('alpha-v1.json', resolve);
    const second = await upload('alpha-v1.json', resolve);
    expect(first.outcome).toBe('new');
    expect(second.outcome).toBe('already-loaded');
    expect(second.uuid).toBe(first.uuid);
    expect(resolve).not.toHaveBeenCalled();
    expect(await catalogs()).toHaveLength(1);
  });

  it('an export of a stored document re-imports as the same document (round-trip)', async () => {
    const first = await upload('no-document-id.json');
    const rec = (await ArtifactRepository.forType('catalog').get(first.uuid!))!;
    const again = await importWithIdentity({
      ...parseOscalDocument<OscalArtifact>(JSON.parse(serializeArtifact(rec))),
      origin: 'imported',
      source: 'upload',
    });
    expect(again.outcome).toBe('already-loaded');
    expect(await catalogs()).toHaveLength(1);
  });

  it('different documents with the same title are both kept', async () => {
    await upload('alpha-v1.json');
    const r = await upload('alpha-lookalike.json');
    expect(r.outcome).toBe('new');
    expect(await catalogs()).toHaveLength(2);
  });

  it('another version asks; "update" replaces the content in place and keeps the record uuid', async () => {
    const first = await upload('alpha-v1.json');
    const resolve = always('update');
    const r = await upload('alpha-v2.json', resolve);
    expect(resolve).toHaveBeenCalledTimes(1);
    const prompt = resolve.mock.calls[0]![0];
    expect(prompt.kind).toBe('other-version');
    expect(
      prompt.kind === 'other-version' && [prompt.existing.version, prompt.incoming.version],
    ).toEqual(['1.0.0', '2.0.0']);
    expect(r.outcome).toBe('updated');
    expect(r.uuid).toBe(first.uuid);
    const all = await catalogs();
    expect(all).toHaveLength(1);
    expect(all[0]!.uuid).toBe(first.uuid);
    expect(all[0]!.artifact.uuid).toBe(first.uuid);
    expect(all[0]!.artifact.metadata.version).toBe('2.0.0');
    expect(all[0]!.artifact.controls?.map((c) => c.id)).toEqual(['al-1', 'al-2']);
    expect(all[0]!.identity?.sourceUuids).toContain('a1000000-0000-4000-8000-000000000003');
    // The same new-version file again is now "already loaded".
    expect((await upload('alpha-v2.json', resolve)).outcome).toBe('already-loaded');
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('a profile referencing the catalog still resolves after an update in place', async () => {
    const cat = await upload('alpha-v1.json');
    const prof = await upload('profile-referencing-alpha.json');
    await upload('alpha-v2.json', always('update'));
    const profile = (await ArtifactRepository.forType<Profile>('profile').get(prof.uuid!))!;
    const resolved = resolveProfileImportSource(
      profile.artifact.imports[0]!,
      profile.artifact.backMatter,
      await catalogs(),
      [],
    );
    expect(resolved?.type).toBe('catalog');
    expect(resolved?.item.uuid).toBe(cat.uuid);
    expect(resolved?.item.artifact.metadata.version).toBe('2.0.0');
  });

  it('"keep both" adds a second record; "cancel" writes nothing', async () => {
    await upload('alpha-v1.json');
    expect((await upload('alpha-v2.json', always('cancel'))).outcome).toBe('cancelled');
    expect(await catalogs()).toHaveLength(1);
    const kept = await upload('alpha-v2.json', always('keep-both'));
    expect(kept.outcome).toBe('kept-both');
    const all = await catalogs();
    expect(all).toHaveLength(2);
    expect(all.map((r) => r.artifact.metadata.version).sort()).toEqual(['1.0.0', '2.0.0']);
  });

  it('without a resolver nothing is ever overwritten (fail safe = cancel)', async () => {
    await upload('alpha-v1.json');
    expect((await upload('alpha-v2.json')).outcome).toBe('cancelled');
    expect((await catalogs())[0]!.artifact.metadata.version).toBe('1.0.0');
  });

  it('conflicting matches are never updated: only "keep both" or cancel', async () => {
    await upload('alpha-v1.json');
    await upload('beta-v1.json');
    const resolve = always('update');
    const r = await upload('conflicting.json', resolve);
    const prompt = resolve.mock.calls[0]![0];
    expect(prompt.kind).toBe('conflict');
    expect(prompt.kind === 'conflict' && prompt.matches.map((m) => m.title).sort()).toEqual([
      'Identity Alpha',
      'Identity Beta',
    ]);
    expect(r.outcome).toBe('conflict');
    const all = await catalogs();
    expect(all).toHaveLength(2);
    expect(all.map((c) => c.artifact.metadata.version)).toEqual(['1.0.0', '1.0.0']);
    expect((await upload('conflicting.json', always('keep-both'))).outcome).toBe('kept-both');
    expect(await catalogs()).toHaveLength(3);
  });

  it('a document without document-ids gets a TALOS document-id, stays schema-valid, and its re-upload matches by uuid', async () => {
    const r = await upload('no-document-id.json');
    const rec = (await ArtifactRepository.forType<Catalog>('catalog').get(r.uuid!))!;
    expect(rec.artifact.metadata.documentIds).toEqual([
      { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: 'd1000000-0000-4000-8000-000000000001' },
    ]);
    expect((await checkArtifactCompliance('catalog', rec.artifact)).status).toBe('compliant');
    const again = await upload('no-document-id.json');
    expect(again.outcome).toBe('already-loaded');
    expect(again.tier).toBe('uuid');
  });

  it('an update in place keeps every document-id the record had (identity never shrinks)', async () => {
    const first = await upload('no-document-id.json');
    await upload('no-document-id-v2.json', always('update'));
    const rec = (await ArtifactRepository.forType<Catalog>('catalog').get(first.uuid!))!;
    expect(rec.artifact.metadata.version).toBe('1.1.0');
    expect(rec.artifact.metadata.documentIds).toEqual([
      { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: 'd1000000-0000-4000-8000-000000000001' },
    ]);
  });

  it('keep both: a file without document-id next to a record with ids shares that record\'s ids, whatever their scheme (ADR-0046 §2)', async () => {
    const first = await upload('no-document-id.json'); // gets a TALOS RFC 9562 id
    const kept = await upload('no-document-id-v2.json', always('keep-both'));
    expect(kept.outcome).toBe('kept-both');
    const [a, b] = await Promise.all(
      [first.uuid!, kept.uuid!].map((u) => ArtifactRepository.forType<Catalog>('catalog').get(u)),
    );
    expect(b!.artifact.metadata.documentIds).toEqual(a!.artifact.metadata.documentIds);
    expect(a!.artifact.metadata.documentIds).toEqual([
      { scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: 'd1000000-0000-4000-8000-000000000001' },
    ]);
  });

  it('identity is per artifact type (BSI gives its GS++ catalog and profile the same document-id)', async () => {
    const shared = [
      {
        scheme: 'https://www.ietf.org/rfc/rfc9562',
        identifier: 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334',
      },
    ];
    const cat = doc<Catalog>('alpha-v1.json');
    cat.artifact.metadata.documentIds = shared;
    const prof = doc<Profile>('profile-referencing-alpha.json');
    prof.artifact.metadata.documentIds = shared;
    const a = await importWithIdentity({ ...cat, origin: 'imported', source: 'upload' });
    const b = await importWithIdentity({ ...prof, origin: 'imported', source: 'upload' });
    expect([a.outcome, b.outcome]).toEqual(['new', 'new']);
  });

  it('keeps the document uuid on a new upload, and picks a fresh one when another document holds it', async () => {
    const a = await upload('alpha-v1.json');
    expect(a.uuid).toBe('a1000000-0000-4000-8000-000000000001');
    const look = doc<Catalog>('alpha-lookalike.json');
    look.artifact.uuid = a.uuid!;
    const b = await importWithIdentity({ ...look, origin: 'imported', source: 'upload' });
    expect(b.outcome).toBe('new');
    expect(b.uuid).not.toBe(a.uuid);
    const rec = (await ArtifactRepository.forType<Catalog>('catalog').get(b.uuid!))!;
    expect(rec.artifact.uuid).toBe(b.uuid);
  });
});

describe('library adopt (adoptLibraryArtifact path)', () => {
  it('adopting twice leaves one record (new uuid, origin user, library path recorded)', async () => {
    const first = await adopt('alpha-v1.json');
    const second = await adopt('alpha-v1.json', always('update'));
    expect(first.outcome).toBe('new');
    expect(first.uuid).not.toBe('a1000000-0000-4000-8000-000000000001');
    expect(second.outcome).toBe('already-loaded');
    const all = await catalogs();
    expect(all).toHaveLength(1);
    expect(all[0]!.origin).toBe('user');
    expect(all[0]!.identity).toEqual({
      sourceUuids: ['a1000000-0000-4000-8000-000000000001'],
      libraryPath: PATH,
    });
  });

  it('an upload of a downloaded copy of an adopted document is "already loaded"', async () => {
    await adopt('alpha-v1.json');
    expect((await upload('alpha-v1.json')).outcome).toBe('already-loaded');
    expect(await catalogs()).toHaveLength(1);
  });

  it('a new upstream version of a document without document-ids matches by library path', async () => {
    const first = await adopt('no-document-id.json');
    const v2 = doc<Catalog>('no-document-id-v2.json');
    v2.artifact.uuid = 'd2000000-0000-4000-8000-000000000001'; // upstream rotated the uuid
    const resolve = always('update');
    const r = await importWithIdentity(
      { ...v2, origin: 'user', source: 'library', libraryPath: PATH },
      resolve,
    );
    expect(r.tier).toBe('library-path');
    expect(r.outcome).toBe('updated');
    expect(r.uuid).toBe(first.uuid);
  });
});

describe('observability', () => {
  it('logs every decision with decision_ids ADR-0043 and counts outcomes', async () => {
    const info = vi.spyOn(logger, 'info');
    const warn = vi.spyOn(logger, 'warn');
    await upload('alpha-v1.json');
    await upload('alpha-v1.json');
    await upload('alpha-v2.json', always('update'));
    await upload('beta-v1.json');
    await upload('conflicting.json', always('cancel'));
    expect(getIdentityImportStats().byOutcome).toEqual({
      new: 2,
      'already-loaded': 1,
      updated: 1,
      'kept-both': 0,
      conflict: 1,
      cancelled: 0,
    });
    expect(getIdentityImportStats().bySource).toEqual({ upload: 5, library: 0 });
    const records = [...info.mock.calls, ...warn.mock.calls].filter(
      (c) => c[0] === 'Artifact identity decision',
    );
    expect(records).toHaveLength(5);
    for (const [, ids, ctx] of records) {
      expect(ids).toContain('ADR-0043');
      expect(ctx).toMatchObject({ source: 'upload', type: 'catalog' });
      expect(ctx).toHaveProperty('outcome');
      expect(ctx).toHaveProperty('decision');
    }
    expect(
      warn.mock.calls.some(
        (c) =>
          c[0] === 'Artifact identity decision' &&
          (c[2] as { outcome: string }).outcome === 'conflict',
      ),
    ).toBe(true);
    info.mockRestore();
    warn.mockRestore();
  });
});
