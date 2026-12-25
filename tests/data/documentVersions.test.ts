/**
 * What TALOS writes about a document's identity (ADR-0062): a document-id that stays and differs from
 * the root uuid, a new root uuid for every changed version, whole-second UTC timestamps, and references
 * between documents that survive export and import elsewhere.
 * Decision IDs: ADR-0062, ADR-0043, ADR-0054, ADR-0001. Covers TEST-DOCVER-01.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalUpload, serializeArtifact } from '@/data/fileIo';
import { toPortableRecord, toPortableRecords } from '@/data/portableExport';
import { generateAssessmentPlan } from '@/data/assessmentPlanGeneration';
import { createAssessmentResults, resultsPlan } from '@/data/assessmentResultsGeneration';
import { createPoam, poamResults } from '@/data/poamGeneration';
import { createBlankProfile } from '@/features/profiles/blank';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { createBlankSsp } from '@/features/ssps/blank';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { Profile } from '@/models/profile';
import { nowTimestamp } from '@/models/timestamps';

const SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const freshDb = () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
};
beforeEach(freshDb);

const repo = <T extends OscalArtifact>(type: OscalArtifactType) => ArtifactRepository.forType<T>(type);
async function exported(type: OscalArtifactType, uuid: string): Promise<string> {
  return serializeArtifact(await toPortableRecord((await repo(type).get(uuid))!));
}
const rootOf = (text: string) => parseOscalUpload<OscalArtifact>(text).record.artifact;
async function upload(text: string, choice: 'update' | 'keep-both' | 'cancel' = 'update') {
  const { type, record, document } = parseOscalUpload<OscalArtifact>(text);
  return importWithIdentity({ type, artifact: record.artifact, origin: 'imported', source: 'upload', document }, async () => choice);
}
async function store<T extends OscalArtifact>(type: OscalArtifactType, artifact: T): Promise<StoredArtifact<T>> {
  return repo<T>(type).create({ uuid: artifact.uuid, type, origin: 'user', artifact });
}

describe('new documents', () => {
  it.each([
    ['profile', createBlankProfile],
    ['component-definition', createBlankComponentDefinition],
    ['SSP', createBlankSsp],
  ])('%s: a version-4 document-id different from the uuid, whole-second timestamp', (_n, create) => {
    const a = create() as OscalArtifact;
    const [id, ...more] = a.metadata.documentIds!;
    expect(more).toEqual([]);
    expect(id!.scheme).toBe('https://www.ietf.org/rfc/rfc9562');
    expect(id!.identifier).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
    expect(id!.identifier).not.toBe(a.uuid);
    expect(a.metadata.lastModified).toMatch(SECONDS);
  });

  it('timestamps have whole seconds in UTC', () => {
    expect(nowTimestamp(new Date('2026-12-21T10:11:12.999Z'))).toBe('2026-12-21T10:11:12Z');
  });

  it('no code writes a millisecond timestamp into a document', () => {
    const files = readdirSync(join(__dirname, '../../src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    const offenders = files.filter((f) =>
      /(lastModified|collected|start|end|deadline)\s*[:=]\s*[^;\n]*new Date\(\)\.toISOString\(\)(?!\.slice)/.test(
        readFileSync(join(__dirname, '../../src', f), 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });
});

describe('root uuid per version', () => {
  it('a changed document is exported with a new uuid and the same document-id; the record key stays', async () => {
    const p = createBlankProfile();
    p.metadata.title = 'P';
    await store('profile', p);
    const v1 = rootOf(await exported('profile', p.uuid));
    expect(v1.uuid).toBe(p.uuid);

    await repo<Profile>('profile').update(p.uuid, { ...p, metadata: { ...p.metadata, title: 'P2' } });
    const v2 = rootOf(await exported('profile', p.uuid));
    expect(v2.uuid).not.toBe(v1.uuid);
    expect(v2.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
    expect(v2.metadata.documentIds).toEqual(v1.metadata.documentIds);
    expect((await repo('profile').get(p.uuid))!.artifact.uuid).toBe(p.uuid);
    // The same version is always exported with the same uuid.
    expect(rootOf(await exported('profile', p.uuid)).uuid).toBe(v2.uuid);
  });

  it('an unchanged import is exported with the uuid it came with, also from the library or as an update', async () => {
    const doc = (uuid: string, version: string) =>
      ({ uuid, metadata: { title: 'X', version, oscalVersion: '1.2.3', lastModified: '2026-12-01T00:00:00Z', documentIds: [{ identifier: 'doc-x' }] }, imports: [] }) as unknown as OscalArtifact;
    const u1 = '11111111-0000-4000-8000-000000000001';
    const u2 = '11111111-0000-4000-8000-000000000002';
    const first = await importWithIdentity({ type: 'profile', artifact: doc(u1, '1'), origin: 'user', source: 'library', libraryPath: 'a.json' });
    expect(first.uuid).not.toBe(u1);
    expect(rootOf(await exported('profile', first.uuid!)).uuid).toBe(u1);

    const second = await importWithIdentity({ type: 'profile', artifact: doc(u2, '2'), origin: 'user', source: 'library' }, async () => 'update');
    expect(second).toMatchObject({ outcome: 'updated', uuid: first.uuid });
    expect(rootOf(await exported('profile', first.uuid!)).uuid).toBe(u2);
  });

  it('versions travel: the other workspace recognizes the document by its document-id and updates it in place', async () => {
    const p = createBlankProfile();
    p.metadata.title = 'P';
    p.metadata.lastModified = '2026-12-01T00:00:00Z';
    await store('profile', p);
    const v1 = await exported('profile', p.uuid);
    await repo<Profile>('profile').update(p.uuid, { ...p, metadata: { ...p.metadata, version: '2.0.0', lastModified: '2026-12-02T00:00:00Z' } });
    const v2 = await exported('profile', p.uuid);
    expect((await upload(v2)).outcome).toBe('already-loaded');

    freshDb();
    const there = await upload(v1);
    const update = await upload(v2);
    expect(update).toMatchObject({ outcome: 'updated', tier: 'document-id', uuid: there.uuid });
    expect(await repo('profile').count()).toBe(1);
  });

  it('a version whose document-ids another tool dropped is still found by its uuid', async () => {
    const p = createBlankProfile();
    await store('profile', p);
    await repo<Profile>('profile').update(p.uuid, { ...p, metadata: { ...p.metadata, title: 'Changed' } });
    const doc = JSON.parse(await exported('profile', p.uuid)) as { profile: { metadata: Record<string, unknown> } };
    delete doc.profile.metadata['document-ids'];
    expect(await upload(JSON.stringify(doc))).toMatchObject({ outcome: 'already-loaded', tier: 'uuid', uuid: p.uuid });
  });
});

describe('references between assessment documents', () => {
  it('plan, results and POA&M find each other here and, after export of edited versions, in another workspace', async () => {
    const ssp = await store('systemSecurityPlan', createBlankSsp());
    const { plan } = generateAssessmentPlan({
      ssp: ssp as never, title: 'Run', keyword: 'run', filters: {}, profiles: [], catalogs: [], index: new Map() as never,
    } as never);
    const planRecord = await store<AssessmentPlan>('assessmentPlan', plan);
    const results = await store<AssessmentResults>('assessmentResults', createAssessmentResults({ plan: planRecord, title: 'R' }));
    const { poam } = createPoam({ results, title: 'M', factsOf: () => undefined });
    await store<PlanOfActionAndMilestones>('planOfActionAndMilestones', poam);
    // Edit every document once: their exported uuids now differ from the record keys.
    for (const [type, uuid] of [['assessmentPlan', plan.uuid], ['assessmentResults', results.uuid], ['planOfActionAndMilestones', poam.uuid]] as const) {
      await repo(type).update(uuid, (await repo(type).get(uuid))!.artifact);
    }
    const check = async () => {
      const [p] = await repo<AssessmentPlan>('assessmentPlan').getAll();
      const [r] = await repo<AssessmentResults>('assessmentResults').getAll();
      const [m] = await repo<PlanOfActionAndMilestones>('planOfActionAndMilestones').getAll();
      expect(resultsPlan(r!.artifact, [p!])?.uuid).toBe(p!.uuid);
      expect(poamResults(m!.artifact, [r!]).map((x) => x.uuid)).toEqual([r!.uuid]);
    };
    await check();
    const all = (await Promise.all((['assessmentPlan', 'assessmentResults', 'planOfActionAndMilestones'] as const).map((t) => repo(t).getAll()))).flat();
    const files = (await toPortableRecords(all)).map(serializeArtifact);
    // Named by the plan's document-id, not by a uuid that only this workspace knows.
    expect(files[1]).toContain(plan.metadata.documentIds![0]!.identifier);
    expect(files[1]).not.toContain(plan.uuid);
    freshDb();
    for (const f of files) await upload(f);
    await check();
  });

  it('results of one plan are never taken for those of another plan with the same title', async () => {
    const ssp = await store('systemSecurityPlan', createBlankSsp());
    const make = () =>
      generateAssessmentPlan({ ssp: ssp as never, title: 'Run', keyword: 'run', filters: {}, profiles: [], catalogs: [], index: new Map() as never } as never).plan;
    const [first, second] = [await store('assessmentPlan', make()), await store('assessmentPlan', make())];
    const results = createAssessmentResults({ plan: first, title: 'R' });
    expect(resultsPlan(results, [first, second])?.uuid).toBe(first.uuid);
    expect(resultsPlan(results, [second])).toBeUndefined();
  });
});
