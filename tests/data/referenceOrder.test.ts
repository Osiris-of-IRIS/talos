/**
 * The resolution order of ADR-0064: choice, document-id, root uuid, path, file name, title — the whole
 * order over the workspace, then over the BSI library. `attachment:` links count as file names, library
 * entries also match by BSI's official title, and a remembered choice settles what the ids leave open.
 * Covers TEST-REF-08.
 */
import { describe, it, expect } from 'vitest';
import {
  candidateFromRecord,
  findReferencedById,
  resolveReference,
  type ReferenceContext,
} from '@/data/referenceResolution';
import { bindReference, makeReferencesPortable } from '@/models/portableReferences';
import { bindTargetOf } from '@/features/shared/references/binding';
import { getLibraryManifest, type LibraryManifestEntry } from '@/data/libraryManifest';
import type { StoredArtifact } from '@/data/db';
import type { BackMatter, Resource } from '@/models/oscalBase';
import type { Catalog } from '@/models/catalog';

// adr_refs: ["ADR-0064", "ADR-0054"]

const KERNEL = 'control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json';

function catalog(uuid: string, o: { title?: string; documentId?: string; libraryPath?: string } = {}): StoredArtifact<Catalog> {
  return {
    uuid,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid,
      metadata: {
        title: o.title ?? uuid,
        version: '1',
        oscalVersion: '1.2.3',
        ...(o.documentId ? { documentIds: [{ identifier: o.documentId }] } : {}),
      },
    } as Catalog,
    ...(o.libraryPath ? { identity: { libraryPath: o.libraryPath } } : {}),
  };
}

const bm = (r: Partial<Resource>): BackMatter => ({ resources: [{ uuid: 'res', ...r }] });
const ctx = (records: StoredArtifact<Catalog>[], library: LibraryManifestEntry[] = []): ReferenceContext<StoredArtifact<Catalog>> => ({
  targetTypes: ['catalog', 'profile'],
  candidates: records.map((r) => candidateFromRecord(r)),
  library,
});
const resolve = (r: Partial<Resource>, records: StoredArtifact<Catalog>[], library: LibraryManifestEntry[] = []) =>
  resolveReference({ href: '#res', backMatter: bm(r) }, ctx(records, library));

describe('order', () => {
  const byId = catalog('by-id', { documentId: 'doc' });
  const byPath = catalog('by-path', { libraryPath: 'control_layer/X/X-catalog.json' });
  const byName = catalog('by-name', { libraryPath: 'elsewhere/X-catalog.json' });
  const byTitle = catalog('by-title', { title: 'X' });
  const all: Partial<Resource> = {
    title: 'X',
    documentIds: [{ identifier: 'doc' }],
    rlinks: [{ href: 'https://raw.githubusercontent.com/BSI-Bund/Stand-der-Technik-Bibliothek/main/control_layer/X/X-catalog.json' }],
  };

  it.each([
    [[byTitle, byName, byPath, byId], 'by-id', 'document-id'],
    [[byTitle, byName, byPath], 'by-path', 'path'],
    [[byTitle, byName], 'by-name', 'file-name'],
    [[byTitle], 'by-title', 'title'],
  ] as const)('the strongest remaining match decides (%#)', (records, uuid, tier) => {
    const r = resolve(all, [...records]);
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'workspace', tier, value: { uuid } } });
  });

  it('a weak workspace match beats a strong library match (workspace first)', () => {
    const entry = { path: 'control_layer/X/X-catalog.json', artifactType: 'catalog', title: 'Other', category: '', sha: '', size: 1, documentIds: ['doc'] };
    expect(resolve(all, [byTitle], [entry])).toMatchObject({ match: { kind: 'workspace', tier: 'title' } });
    expect(resolve(all, [], [entry])).toMatchObject({ match: { kind: 'library', tier: 'document-id' } });
  });
});

describe('BSI component-definitions (real library index)', () => {
  const library = getLibraryManifest().entries;
  it('reads the file name of an attachment: link', () => {
    const r = resolve({ title: 'BSI Stand-der-Technik Kernel OSCAL catalog', rlinks: [{ href: 'attachment:BSI-Stand-der-Technik-Kernel-catalog.json' }] }, [], library);
    expect(r).toMatchObject({ status: 'resolved', match: { kind: 'library', tier: 'file-name', entry: { path: KERNEL } } });
  });

  it('matches the official title; catalog and profile sharing it are ambiguous, never guessed', () => {
    const gs = { title: 'Anwenderkatalog Grundschutz++', rlinks: [{ href: '../profile-7b368e60-8193-5835-af99-1e39a8ad66ac.json' }] };
    const r = resolve(gs, [], library);
    expect(r).toMatchObject({ status: 'ambiguous', tier: 'title' });
    expect(resolveReference({ href: '#res', backMatter: bm(gs) }, { targetTypes: ['catalog'], candidates: [], library })).toMatchObject({
      status: 'resolved',
      match: { kind: 'library', tier: 'title' },
    });
  });

  it('matches a library document by its root uuid', () => {
    const entry = library.find((e) => e.path === KERNEL)!;
    expect(entry.uuid).toBeTruthy();
    expect(resolveReference({ href: `#${entry.uuid}` }, ctx([], library))).toMatchObject({ match: { kind: 'library', tier: 'uuid' } });
  });
});

describe('a choice sticks (ADR-0064 §4)', () => {
  const v1 = catalog('v1', { documentId: 'doc' });
  const v2 = catalog('v2', { documentId: 'doc' });
  const doc: { backMatter?: BackMatter } = { backMatter: bm({ documentIds: [{ identifier: 'doc' }] }) };

  it('settles two stored versions of one document, until the chosen record is gone', () => {
    const spec = { href: '#res', backMatter: doc.backMatter };
    expect(resolveReference(spec, ctx([v1, v2])).status).toBe('ambiguous');
    const chosen = structuredClone(doc);
    const href = bindReference(chosen, '#res', bindTargetOf(v2));
    expect(resolveReference({ href, backMatter: chosen.backMatter }, ctx([v1, v2]))).toMatchObject({
      status: 'resolved',
      match: { tier: 'choice', value: { uuid: 'v2' } },
    });
    expect(resolveReference({ href, backMatter: chosen.backMatter }, ctx([v1]))).toMatchObject({ match: { tier: 'document-id', value: { uuid: 'v1' } } });
    // Choosing again replaces the choice.
    bindReference(chosen, '#res', bindTargetOf(v1));
    expect(resolveReference({ href, backMatter: chosen.backMatter }, ctx([v1, v2]))).toMatchObject({ match: { value: { uuid: 'v1' } } });
    expect(findReferencedById({ href, backMatter: chosen.backMatter }, [v2, v1])?.uuid).toBe('v1');
  });

  it('is dropped on export, other props kept; the stored document is unchanged', () => {
    const chosen = structuredClone(doc);
    chosen.backMatter!.resources![0]!.props = [{ name: 'type', value: 'catalog' }];
    bindReference(chosen, '#res', bindTargetOf(v2));
    const before = structuredClone(chosen);
    const out = makeReferencesPortable(chosen, new Map()) as { backMatter: BackMatter };
    expect(out.backMatter.resources![0]!.props).toEqual([{ name: 'type', value: 'catalog' }]);
    expect(JSON.stringify(out)).not.toContain('v2');
    expect(chosen).toEqual(before);
  });
});

it('links between assessment documents never resolve by title alone (§5)', () => {
  const other = catalog('other', { title: 'Audit 2026' });
  expect(findReferencedById({ href: '#res', backMatter: bm({ title: 'Audit 2026' }) }, [other])).toBeUndefined();
});
