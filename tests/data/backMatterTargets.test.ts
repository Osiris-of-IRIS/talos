/**
 * Which document of the workspace a back-matter entry names (ADR-0111 §1): by choice, id, path or file name; never by its title, and never
 * a guess among several. Decision IDs: ADR-0001, ADR-0111, ADR-0067. Covers TEST-BACKMATTER-01.
 */
import { describe, it, expect } from 'vitest';
import { backMatterTargets } from '@/data/backMatterTargets';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifactType, Resource } from '@/models/oscalBase';
import { libraryRawUrl } from '@/config';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function doc(type: OscalArtifactType, title: string, over: { id?: string; path?: string; resources?: Resource[]; body?: object } = {}): StoredArtifact {
  const id = uuid();
  return {
    uuid: id,
    type,
    origin: 'user',
    artifact: {
      uuid: id,
      metadata: { title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z', ...(over.id ? { documentIds: [{ identifier: over.id }] } : {}) },
      ...(over.resources ? { backMatter: { resources: over.resources } } : {}),
      ...over.body,
    },
    ...(over.path ? { identity: { libraryPath: over.path } } : {}),
  } as unknown as StoredArtifact;
}
const entry = (over: Partial<Resource> = {}): Resource => ({ uuid: uuid(), title: 'Entry', ...over });
const named = (resource: Resource, pool: StoredArtifact[], type: OscalArtifactType = 'catalog', body?: object) =>
  backMatterTargets(doc(type, 'From', { resources: [resource], body }), pool).get(resource.uuid)?.document?.uuid;

describe('backMatterTargets', () => {
  const ssp = doc('systemSecurityPlan', 'Domänen-Controller', { id: 'ssp-1' });
  const catalog = doc('catalog', 'Catalog', { path: 'control_layer/A++/A-catalog.json' });

  it('by document-id, by uuid, by the address in the BSI library and by file name', () => {
    expect(named(entry({ documentIds: [{ identifier: 'ssp-1' }] }), [ssp, catalog])).toBe(ssp.uuid);
    expect(named(entry({ documentIds: [{ identifier: ssp.uuid }] }), [ssp, catalog])).toBe(ssp.uuid);
    expect(named(entry({ rlinks: [{ href: libraryRawUrl('control_layer/A++/A-catalog.json') }] }), [ssp, catalog])).toBe(catalog.uuid);
    expect(named(entry({ rlinks: [{ href: 'attachment:A-catalog.json' }] }), [ssp, catalog])).toBe(catalog.uuid);
  });

  it('not by title alone, and not what the workspace does not have', () => {
    expect(named(entry({ title: 'Domänen-Controller' }), [ssp])).toBeUndefined();
    expect(named(entry({ rlinks: [{ href: 'https://example.org/policy.pdf' }] }), [ssp, catalog])).toBeUndefined();
  });

  it('two that fit: no guess, unless the document says which kind it means or the user chose', () => {
    // BSI gives a profile and its resolved catalog one document-id.
    const pool = [doc('profile', 'P', { id: 'both' }), doc('catalog', 'C', { id: 'both' })];
    const both = entry({ documentIds: [{ identifier: 'both' }] });
    expect(named(both, pool)).toBeUndefined();
    expect(named(both, pool, 'systemSecurityPlan', { importProfile: { href: `#${both.uuid}` } })).toBe(pool[0]!.uuid);
    const versions = [doc('catalog', 'v1', { id: 'v' }), doc('catalog', 'v2', { id: 'v' })];
    const either = entry({ documentIds: [{ identifier: 'v' }] });
    expect(named(either, versions)).toBeUndefined();
    expect(named({ ...either, props: withTalosProp(undefined, TALOS_PROP.resolvedRecord, versions[1]!.uuid) }, versions)).toBe(versions[1]!.uuid);
  });

  it('several that fit are said, with what the document uses the entry for; not those that only share a title', () => {
    const versions = [doc('profile', 'v1', { id: 'v' }), doc('profile', 'v2', { id: 'v' })];
    const either = entry({ documentIds: [{ identifier: 'v' }] });
    const of = (resource: Resource, type: OscalArtifactType, body?: object) => backMatterTargets(doc(type, 'From', { resources: [resource], body }), versions).get(resource.uuid);
    expect(of(either, 'systemSecurityPlan')).toMatchObject({ count: 2, document: undefined, reference: undefined });
    expect(of(either, 'systemSecurityPlan', { importProfile: { href: `#${either.uuid}` } })).toMatchObject({ count: 2, reference: { kind: 'ssp-baseline', targetTypes: ['profile'] } });
    const twins = [doc('profile', 'Same'), doc('profile', 'Same')];
    const byTitle = entry({ title: 'Same' });
    expect(backMatterTargets(doc('systemSecurityPlan', 'From', { resources: [byTitle] }), twins).size).toBe(0);
  });

  it('a file name is no proof where the reference needs an id (ADR-0067 §5)', () => {
    const plan = doc('assessmentPlan', 'Plan', { path: 'x/plan.json' });
    const byName = entry({ rlinks: [{ href: 'plan.json' }] });
    expect(named(byName, [plan])).toBe(plan.uuid);
    expect(named(byName, [plan], 'assessmentResults', { importAp: { href: `#${byName.uuid}` } })).toBeUndefined();
  });

  it('never the document itself', () => {
    const resource = entry({ documentIds: [{ identifier: 'self' }] });
    const self = doc('catalog', 'Self', { id: 'self', resources: [resource] });
    expect(backMatterTargets(self, [self]).size).toBe(0);
  });

  it('300 entries and 300 documents take less than a second', () => {
    const pool = Array.from({ length: 300 }, (_, i) => doc('catalog', `C${i}`, { id: `id-${i}` }));
    const from = doc('catalog', 'Big', { resources: pool.map((_, i) => entry({ documentIds: [{ identifier: `id-${i}` }] })) });
    const start = performance.now();
    expect(backMatterTargets(from, pool).size).toBe(300);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
