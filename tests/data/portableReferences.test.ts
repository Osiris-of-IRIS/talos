/**
 * Portable references (ADR-0054 §3–§4, PO Q2/Q4 2026-12-14).
 *  - Export: a back-matter resource that names a workspace document by TALOS's internal record uuid
 *    is exported with that document's own document-id(s) and a link — the BSI raw URL for library
 *    documents, the export file name for documents made in TALOS. Stored documents stay unchanged.
 *  - Binding: after the user picks, uploads or loads the target of an unresolved reference, the
 *    reference gets the target's document-id(s), keeping its original links.
 * Covers TEST-REF-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { bindExternalUrl, bindReference, makeReferencesPortable, type PortableTarget } from '@/models/portableReferences';
import { portableTargetFor, toPortableRecord } from '@/data/portableExport';
import { candidateFromRecord, resolveReference } from '@/data/referenceResolution';
import { defaultFilename } from '@/data/fileIo';
import { libraryRawUrl } from '@/config';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';
import type { BackMatter } from '@/models/oscalBase';

// adr_refs: ["ADR-0054", "ADR-0043", "ADR-0046", "ADR-0040"]

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const RFC = 'https://www.ietf.org/rfc/rfc9562';
const KERNEL_PATH = 'control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json';

function withBackMatter<T extends object>(doc: T, backMatter: BackMatter): T & { backMatter: BackMatter } {
  return { ...doc, backMatter };
}

const profileRecord = (): StoredArtifact<Profile> => ({
  uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
  type: 'profile',
  origin: 'user',
  createdAt: '',
  updatedAt: '',
  artifact: {
    uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
    metadata: {
      title: 'Kernel — Hostsysteme',
      version: '1.0.0',
      oscalVersion: '1.2.3',
      documentIds: [{ scheme: RFC, identifier: 'dddddddd-0000-4000-8000-000000000001' }],
    },
    imports: [{ href: '#x', includeAll: {} }],
  },
});

const kernelRecord = (): StoredArtifact<Catalog> => ({
  uuid: 'bbbbbbbb-0000-4000-8000-000000000002',
  type: 'catalog',
  origin: 'user',
  createdAt: '',
  updatedAt: '',
  identity: { libraryPath: KERNEL_PATH },
  artifact: {
    uuid: 'cccccccc-0000-4000-8000-000000000003',
    metadata: {
      title: 'BSI Stand der Technik Kernel',
      version: '1',
      oscalVersion: '1.2.3',
      documentIds: [{ scheme: RFC, identifier: '870cdae4-9c16-4e96-a357-40b02c02b34c' }],
    },
  } as Catalog,
});

describe('portableTargetFor', () => {
  it('a document made in TALOS: its document-ids and its export file name', () => {
    const p = profileRecord();
    expect(portableTargetFor(p)).toEqual({
      documentIds: p.artifact.metadata.documentIds,
      rlink: { href: defaultFilename(p), mediaType: 'application/oscal.profile+json' },
    });
  });

  it('a library document: its document-ids and the BSI raw URL', () => {
    const k = kernelRecord();
    expect(portableTargetFor(k)).toEqual({
      documentIds: k.artifact.metadata.documentIds,
      rlink: { href: libraryRawUrl(KERNEL_PATH), mediaType: 'application/oscal.catalog+json' },
    });
  });

  it('a document without document-ids falls back to its root uuid as identifier', () => {
    const k = kernelRecord();
    k.artifact.metadata.documentIds = undefined;
    expect(portableTargetFor(k).documentIds).toEqual([{ identifier: k.artifact.uuid }]);
  });
});

describe('makeReferencesPortable (pure)', () => {
  const target: PortableTarget = {
    documentIds: [{ scheme: RFC, identifier: 'dddddddd-0000-4000-8000-000000000001' }],
    rlink: { href: 'profile-kernel-hostsysteme-aaaaaaaa.json', mediaType: 'application/oscal.profile+json' },
  };
  const targets = new Map([['aaaaaaaa-0000-4000-8000-000000000001', target]]);

  it('replaces the internal id with the target’s document-ids and adds the link', () => {
    const doc = withBackMatter({ uuid: 's' }, {
      resources: [{ uuid: 'r1', title: 'Kernel — Hostsysteme', documentIds: [{ identifier: 'AAAAAAAA-0000-4000-8000-000000000001' }] }],
    });
    const out = makeReferencesPortable(doc, targets);
    expect(out.backMatter.resources![0]).toEqual({
      uuid: 'r1',
      title: 'Kernel — Hostsysteme',
      documentIds: target.documentIds,
      rlinks: [target.rlink],
    });
  });

  it('keeps links a resource already has, and leaves publisher ids and unknown ids alone', () => {
    const doc = withBackMatter({ uuid: 's' }, {
      resources: [
        { uuid: 'r1', documentIds: [{ identifier: 'aaaaaaaa-0000-4000-8000-000000000001' }], rlinks: [{ href: 'https://x.org/p.json' }] },
        { uuid: 'r2', documentIds: [{ scheme: RFC, identifier: 'aaaaaaaa-0000-4000-8000-000000000001' }] },
        { uuid: 'r3', documentIds: [{ identifier: 'unknown' }] },
      ],
    });
    const [r1, r2, r3] = makeReferencesPortable(doc, targets).backMatter.resources!;
    expect(r1!.rlinks).toEqual([{ href: 'https://x.org/p.json' }]);
    expect(r1!.documentIds).toEqual(target.documentIds);
    expect(r2).toEqual(doc.backMatter.resources![1]); // a scheme means it is already a real document-id
    expect(r3).toEqual(doc.backMatter.resources![2]);
  });

  it('does not mutate its input and returns it unchanged when nothing applies', () => {
    const doc = withBackMatter({ uuid: 's' }, { resources: [{ uuid: 'r', documentIds: [{ identifier: 'aaaaaaaa-0000-4000-8000-000000000001' }] }] });
    const before = structuredClone(doc);
    makeReferencesPortable(doc, targets);
    expect(doc).toEqual(before);
    const none = { uuid: 'n' };
    expect(makeReferencesPortable(none, targets)).toBe(none);
  });
});

describe('toPortableRecord (export, workspace-aware)', () => {
  it('exports an SSP’s import-profile resource portably; the stored SSP is unchanged; the file round-trips', async () => {
    const profile = profileRecord();
    await ArtifactRepository.forType<Profile>('profile').create({ uuid: profile.uuid, type: 'profile', origin: 'user', artifact: profile.artifact });
    const ssp = {
      uuid: 'eeeeeeee-0000-4000-8000-000000000005',
      type: 'systemSecurityPlan' as const,
      origin: 'user' as const,
      artifact: {
        uuid: 'eeeeeeee-0000-4000-8000-000000000005',
        importProfile: { href: '#r1' },
        backMatter: { resources: [{ uuid: 'r1', title: 'Kernel — Hostsysteme', documentIds: [{ identifier: profile.uuid }] }] },
      } as unknown as SystemSecurityPlan,
    };
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create(ssp);
    const stored = (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll())[0]!;

    const portable = await toPortableRecord(stored);
    const resource = portable.artifact.backMatter!.resources![0]!;
    expect(resource.documentIds).toEqual(profile.artifact.metadata.documentIds);
    expect(resource.rlinks?.[0]?.href).toBe(defaultFilename({ ...profile, createdAt: '', updatedAt: '' }));
    expect(stored.artifact.backMatter!.resources![0]!.documentIds).toEqual([{ identifier: profile.uuid }]);

    // Outside TALOS the reference now names the profile's own document-id: a fresh workspace that
    // holds the profile under another record uuid still resolves it.
    const elsewhere = { ...profile, uuid: 'ffffffff-0000-4000-8000-000000000009' };
    const r = resolveReference(
      { href: '#r1', backMatter: portable.artifact.backMatter },
      { targetTypes: ['profile'], candidates: [candidateFromRecord(elsewhere)], library: [] },
    );
    expect(r).toMatchObject({ status: 'resolved', match: { tier: 'document-id' } });
  });
});

describe('bindReference / bindExternalUrl (pure)', () => {
  const target = { documentIds: [{ scheme: RFC, identifier: 'dddddddd-0000-4000-8000-000000000001' }], title: 'Picked', mediaType: 'application/oscal.catalog+json' };

  it('adds the target’s document-ids to the named resource, keeping its links and title', () => {
    const doc = withBackMatter({ uuid: 'p' }, { resources: [{ uuid: 'r1', title: 'Orig', rlinks: [{ href: '../x.json' }] }] });
    const href = bindReference(doc, '#r1', target);
    expect(href).toBe('#r1');
    expect(doc.backMatter.resources![0]).toEqual({ uuid: 'r1', title: 'Orig', rlinks: [{ href: '../x.json' }], documentIds: target.documentIds });
  });

  it('does not add a document-id twice', () => {
    const doc = withBackMatter({ uuid: 'p' }, { resources: [{ uuid: 'r1', documentIds: [{ identifier: 'DDDDDDDD-0000-4000-8000-000000000001' }] }] });
    bindReference(doc, '#r1', target);
    expect(doc.backMatter.resources![0]!.documentIds).toHaveLength(1);
  });

  it('a reference without a resource (direct uuid, relative path or URL) gets a new resource; a link is kept as rlink', () => {
    const doc: { uuid: string; backMatter?: BackMatter } = { uuid: 'p' };
    const href = bindReference(doc, 'catalog.json', target);
    expect(href).toMatch(/^#/);
    const res = doc.backMatter!.resources!.find((r) => `#${r.uuid}` === href)!;
    expect(res).toMatchObject({ title: 'Picked', documentIds: target.documentIds, rlinks: [{ href: 'catalog.json', mediaType: 'application/oscal.catalog+json' }] });

    const doc2: { uuid: string; backMatter?: BackMatter } = { uuid: 'p' };
    const href2 = bindReference(doc2, '#gone', target);
    expect(doc2.backMatter!.resources!.find((r) => `#${r.uuid}` === href2)!.rlinks).toBeUndefined();
  });

  it('bindExternalUrl records a URL as the resource’s link (for a URL that could not be loaded)', () => {
    const doc = withBackMatter({ uuid: 'p' }, { resources: [{ uuid: 'r1', title: 'Orig' }] });
    expect(bindExternalUrl(doc, '#r1', 'https://example.org/c.json')).toBe('#r1');
    expect(doc.backMatter.resources![0]!.rlinks).toEqual([{ href: 'https://example.org/c.json' }]);
    const bare: { uuid: string; backMatter?: BackMatter } = { uuid: 'p' };
    const href = bindExternalUrl(bare, '', 'https://example.org/c.json', 'Loaded later');
    expect(bare.backMatter!.resources!.find((r) => `#${r.uuid}` === href)).toMatchObject({
      title: 'Loaded later',
      rlinks: [{ href: 'https://example.org/c.json' }],
    });
  });
});
