/**
 * The shared cross-artifact reference resolver (ADR-0054 §1, PO 2026-12-14): finds the document a
 * reference names by document-id, root uuid, path (relative rlink against the referring document's
 * library path, BSI raw URL, or file name) and title — in the workspace first, then in the bundled
 * BSI library index. Resolves only when exactly one document matches at the strongest tier (PO Q3).
 * Fixtures use the real structure of BSI's Lieferkettensicherheit profile (import resource with a
 * relative rlink, media-type and RFC 9562 document-id) and the real bundled library index.
 * Covers TEST-REF-01.
 */
import { describe, it, expect } from 'vitest';
import {
  candidateFromRecord,
  libraryPathOf,
  resolveReference,
  type ReferenceCandidate,
} from '@/data/referenceResolution';
import { getLibraryManifest } from '@/data/libraryLoader';
import { libraryRawUrl } from '@/config';
import { defaultFilename } from '@/data/fileIo';
import type { StoredArtifact } from '@/data/db';
import type { BackMatter } from '@/models/oscalBase';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';

// adr_refs: ["ADR-0054", "ADR-0043", "ADR-0046", "ADR-0032"]

const KERNEL_DOC_ID = '870cdae4-9c16-4e96-a357-40b02c02b34c';
const KERNEL_PATH = 'control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json';
const LKS_PROFILE_PATH = 'control_layer/Lieferkettensicherheit/sources/profiles/Lieferkettensicherheit-profile.json';
const LKS_DOC_ID = '4d2f44da-dd24-4adb-9e27-515f0d1fd9d5'; // shared by the LKS profile and its resolved catalog
const RESOURCE = '410dc27a-eec8-4b6e-96a4-fd6d0e93f48e';

/** The import resource exactly as BSI writes it (Lieferkettensicherheit-profile.json @ 685defc). */
function bsiBackMatter(overrides: { documentIds?: boolean; rlink?: string; mediaType?: string } = {}): BackMatter {
  return {
    resources: [
      {
        uuid: RESOURCE,
        title: 'BSI Stand der Technik Kernel',
        rlinks: [
          {
            href: overrides.rlink ?? '../../../Kernel/BSI-Stand-der-Technik-Kernel-catalog.json',
            mediaType: overrides.mediaType ?? 'application/oscal.catalog+json',
            hashes: [{ algorithm: 'MD5', value: 'ce27a49609faf56be050cf4957ceb232' }],
          },
        ],
        ...(overrides.documentIds === false
          ? {}
          : { documentIds: [{ identifier: KERNEL_DOC_ID, scheme: 'https://www.ietf.org/rfc/rfc9562' }] }),
      },
    ],
  };
}

function catalog(
  recordUuid: string,
  opts: { title?: string; rootUuid?: string; documentId?: string; libraryPath?: string } = {},
): StoredArtifact<Catalog> {
  return {
    uuid: recordUuid,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid: opts.rootUuid ?? recordUuid,
      metadata: {
        title: opts.title ?? 'Some catalog',
        version: '1',
        oscalVersion: '1.2.3',
        ...(opts.documentId ? { documentIds: [{ identifier: opts.documentId, scheme: 'https://www.ietf.org/rfc/rfc9562' }] } : {}),
      },
    } as Catalog,
    ...(opts.libraryPath ? { identity: { libraryPath: opts.libraryPath } } : {}),
  };
}

function profile(recordUuid: string, opts: { title?: string; documentId?: string } = {}): StoredArtifact<Profile> {
  return {
    uuid: recordUuid,
    type: 'profile',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid: recordUuid,
      metadata: {
        title: opts.title ?? 'Some profile',
        version: '1',
        oscalVersion: '1.2.3',
        ...(opts.documentId ? { documentIds: [{ identifier: opts.documentId }] } : {}),
      },
      imports: [],
    } as Profile,
  };
}

const LIBRARY = getLibraryManifest().entries;
const CATALOG_OR_PROFILE = ['catalog', 'profile'] as const;

function resolve(
  href: string,
  backMatter: BackMatter | undefined,
  records: StoredArtifact[],
  opts: { base?: string; library?: boolean; allowBareRef?: boolean } = {},
) {
  const candidates: ReferenceCandidate<StoredArtifact>[] = records.map((r) => candidateFromRecord(r));
  return resolveReference(
    { href, backMatter, baseLibraryPath: opts.base, allowBareRef: opts.allowBareRef },
    { targetTypes: [...CATALOG_OR_PROFILE], candidates, library: opts.library === false ? [] : LIBRARY },
  );
}

describe('libraryPathOf', () => {
  it('resolves a relative rlink against the referring document’s library folder', () => {
    expect(libraryPathOf('../../../Kernel/BSI-Stand-der-Technik-Kernel-catalog.json', LKS_PROFILE_PATH)).toBe(KERNEL_PATH);
  });
  it('maps a BSI raw URL back to its library path (segments decoded)', () => {
    expect(libraryPathOf(libraryRawUrl('control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json'))).toBe(
      'control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json',
    );
  });
  it('has no library path for a relative link without a base, or a foreign URL', () => {
    expect(libraryPathOf('../x.json')).toBeUndefined();
    expect(libraryPathOf('https://example.org/x.json')).toBeUndefined();
    expect(libraryPathOf('../../../../../x.json', LKS_PROFILE_PATH)).toBeUndefined(); // escapes the library root
  });
});

describe('resolveReference — workspace', () => {
  it('tier document-id: BSI’s import resource finds the adopted Kernel catalog by its document-id', () => {
    const kernel = catalog('rec-kernel', { documentId: KERNEL_DOC_ID, title: 'Different title' });
    const r = resolve(`#${RESOURCE}`, bsiBackMatter(), [catalog('other'), kernel]);
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'workspace', value: kernel, tier: 'document-id' } });
  });

  it('compares document-ids by identifier only (scheme ignored, uuid case-insensitive)', () => {
    const kernel = catalog('rec-kernel', { documentId: KERNEL_DOC_ID.toUpperCase() });
    expect(resolve(`#${RESOURCE}`, bsiBackMatter(), [kernel]).status).toBe('resolved');
  });

  it('tier path: without a document-id, the relative rlink finds the catalog adopted from that library path', () => {
    const kernel = catalog('rec-kernel', { libraryPath: KERNEL_PATH });
    const r = resolve(`#${RESOURCE}`, bsiBackMatter({ documentIds: false }), [kernel], { base: LKS_PROFILE_PATH, library: false });
    expect(r).toMatchObject({ status: 'resolved', match: { value: kernel, tier: 'path' } });
  });

  it('tier file-name: file name matches a record exported by TALOS under that name', () => {
    const made = catalog('9f8e7d6c-0000-4000-8000-000000000001', { title: 'Our catalog' });
    const r = resolve('#res', { resources: [{ uuid: 'res', rlinks: [{ href: defaultFilename(made) }] }] }, [made], { library: false });
    expect(r).toMatchObject({ status: 'resolved', match: { value: made, tier: 'file-name' } });
  });

  it('tier uuid: a direct reference to the document’s root uuid (not the record uuid) resolves', () => {
    const c = catalog('rec-1', { rootUuid: 'root-uuid-1' });
    expect(resolve('#root-uuid-1', undefined, [c])).toMatchObject({ status: 'resolved', match: { value: c, tier: 'uuid' } });
  });

  it('tier uuid: TALOS’s older form (record uuid as document-id identifier) still resolves', () => {
    const c = catalog('rec-1');
    const bm: BackMatter = { resources: [{ uuid: 'res', title: 'x', documentIds: [{ identifier: 'rec-1' }] }] };
    expect(resolve('#res', bm, [c])).toMatchObject({ status: 'resolved', match: { value: c, tier: 'uuid' } });
  });

  it('accepts a bare ref only where the caller allows it (control-implementation source)', () => {
    const c = catalog('rec-1');
    expect(resolve('rec-1', undefined, [c]).status).toBe('unresolved');
    expect(resolve('rec-1', undefined, [c], { allowBareRef: true }).status).toBe('resolved');
  });

  it('tier title: the resource title is the weakest tier', () => {
    const c = catalog('rec-1', { title: 'BSI Stand der Technik Kernel' });
    const r = resolve(`#${RESOURCE}`, bsiBackMatter({ documentIds: false, rlink: 'elsewhere.json' }), [c], { library: false });
    expect(r).toMatchObject({ status: 'resolved', match: { value: c, tier: 'title' } });
  });

  it('the strongest tier wins: a document-id match beats a title match on another record', () => {
    const byTitle = catalog('a', { title: 'BSI Stand der Technik Kernel' });
    const byId = catalog('b', { documentId: KERNEL_DOC_ID });
    expect(resolve(`#${RESOURCE}`, bsiBackMatter(), [byTitle, byId])).toMatchObject({ match: { value: byId } });
  });

  it('several documents at the strongest tier → ambiguous, listing every candidate (PO Q3)', () => {
    const v1 = catalog('v1', { documentId: KERNEL_DOC_ID });
    const v2 = catalog('v2', { documentId: KERNEL_DOC_ID });
    const r = resolve(`#${RESOURCE}`, bsiBackMatter(), [v1, v2]);
    expect(r.status).toBe('ambiguous');
    expect(r.status === 'ambiguous' && r.candidates.map((c) => c.kind === 'workspace' && c.value.uuid)).toEqual(['v1', 'v2']);
  });

  it('a profile and its resolved catalog share a document-id: the rlink media-type decides', () => {
    const cat = catalog('cat', { documentId: LKS_DOC_ID });
    const prof = profile('prof', { documentId: LKS_DOC_ID });
    const bm = (mediaType: string): BackMatter => ({
      resources: [{ uuid: 'res', documentIds: [{ identifier: LKS_DOC_ID }], rlinks: [{ href: 'x.json', mediaType }] }],
    });
    expect(resolve('#res', bm('application/oscal.profile+json'), [cat, prof])).toMatchObject({ match: { value: prof } });
    expect(resolve('#res', bm('application/oscal.catalog+json'), [cat, prof])).toMatchObject({ match: { value: cat } });
    // Without a hint it is genuinely ambiguous.
    const noHint: BackMatter = { resources: [{ uuid: 'res', documentIds: [{ identifier: LKS_DOC_ID }] }] };
    expect(resolve('#res', noHint, [cat, prof]).status).toBe('ambiguous');
  });

  it('only offers candidates of the requested types', () => {
    const c = catalog('rec-1');
    const r = resolveReference(
      { href: '#rec-1' },
      { targetTypes: ['profile'], candidates: [candidateFromRecord(c)], library: [] },
    );
    expect(r.status).toBe('unresolved');
  });
});

describe('resolveReference — BSI library index (offline, bundled)', () => {
  it('not in the workspace: finds the library entry by document-id', () => {
    const r = resolve(`#${RESOURCE}`, bsiBackMatter(), []);
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'library', tier: 'document-id', type: 'catalog' } });
    expect(r.status === 'resolved' && r.match.kind === 'library' && r.match.entry.path).toBe(KERNEL_PATH);
  });

  it('without a document-id: finds the library entry by the relative rlink', () => {
    const r = resolve(`#${RESOURCE}`, bsiBackMatter({ documentIds: false }), [], { base: LKS_PROFILE_PATH });
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'library', tier: 'path' } });
    expect(r.status === 'resolved' && r.match.kind === 'library' && r.match.entry.path).toBe(KERNEL_PATH);
  });

  it('a BSI raw URL resolves to its library entry', () => {
    const r = resolve(libraryRawUrl(KERNEL_PATH), undefined, []);
    expect(r.status === 'resolved' && r.match.kind === 'library' && r.match.entry.path).toBe(KERNEL_PATH);
  });

  it('the workspace comes first: an adopted copy wins over the library entry', () => {
    const kernel = catalog('rec-kernel', { documentId: KERNEL_DOC_ID });
    expect(resolve(`#${RESOURCE}`, bsiBackMatter(), [kernel])).toMatchObject({ match: { kind: 'workspace' } });
  });

  it('skips library entries of another type (mapping collections)', () => {
    const mapping = LIBRARY.find((e) => e.artifactType === 'mapping-collection')!;
    const bm: BackMatter = { resources: [{ uuid: 'res', documentIds: [{ identifier: mapping.documentIds![0]! }] }] };
    expect(resolve('#res', bm, []).status).toBe('unresolved');
  });
});

describe('resolveReference — external and unresolved', () => {
  it('an absolute rlink that matches nothing is external (recorded, not fetched)', () => {
    const bm: BackMatter = { resources: [{ uuid: 'res', rlinks: [{ href: 'https://example.org/profile.json' }] }] };
    expect(resolve('#res', bm, [])).toEqual({ status: 'external', url: 'https://example.org/profile.json' });
  });

  it('an absolute href that matches nothing is external', () => {
    expect(resolve('https://example.org/p.json', undefined, [])).toEqual({ status: 'external', url: 'https://example.org/p.json' });
  });

  it('empty, dangling and base-less relative references are unresolved', () => {
    expect(resolve('  ', undefined, [])).toEqual({ status: 'unresolved', reason: 'empty' });
    expect(resolve('#nothing', undefined, [catalog('a')])).toEqual({ status: 'unresolved', reason: 'no-match' });
    expect(resolve('profile.json', undefined, [], { library: false })).toEqual({ status: 'unresolved', reason: 'no-match' });
  });
});
