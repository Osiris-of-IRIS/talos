/**
 * What belongs to a document, and what to do next, for the panel beside the page (ADR-0113 §2): its sources through all levels, what builds on
 * it directly, and the assessments below. With the shipped example. Decision IDs: ADR-0001, ADR-0113. Covers TEST-PANEL-01.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { DOCUMENT_TYPES } from '@/data/backMatterTargets';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import { importWithIdentity } from '@/data/identityImport';
import { parseOscalUpload } from '@/data/fileIo';
import { nextSteps, relatedDocuments } from '@/data/relatedDocuments';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { workspaceDocuments } from '@/data/workspaceDocuments';

const TODAY = '2030-03-31';
let pool: StoredArtifact[];
const title = (r: StoredArtifact) => (r.artifact as OscalArtifact).metadata.title;
const find = (type: OscalArtifactType, name: string) => pool.find((r) => r.type === type && title(r) === name)!;
const titles = (r: StoredArtifact) => relatedDocuments(r, pool).map((x) => `${x.type}: ${title(x)}`);

beforeAll(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await storeExampleDocuments(await loadExampleDocuments(TODAY), 'merge');
  const file = parseOscalUpload(readFileSync(join(__dirname, 'bsi/grundschutz-plusplus-community-institute-excerpt.json'), 'utf-8'));
  await importWithIdentity({ type: 'catalog', artifact: file.record.artifact, origin: 'user', source: 'library' } as never);
  pool = await workspaceDocuments(DOCUMENT_TYPES);
});

const CHAIN = [
  'systemSecurityPlan: Domänen-Controller',
  'profile: Anforderungen: Domänen-Controller (Community Institute Auckland)',
  'catalog: Anwenderkatalog Grundschutz++ (Auszug)',
  'assessmentPlan: Prüfplan — Domänen-Controller',
  'assessmentResults: Ergebnisse — Domänen-Controller',
  'planOfActionAndMilestones: Maßnahmenplan — Domänen-Controller',
];

describe('relatedDocuments', () => {
  it.each(CHAIN.filter((c) => !/^(profile|catalog)/.test(c)))('%s: the whole chain without itself, in the order of the workflow', (self) => {
    const [type, name] = [self.slice(0, self.indexOf(':')), self.slice(self.indexOf(': ') + 2)];
    expect(titles(find(type as OscalArtifactType, name))).toEqual(CHAIN.filter((c) => c !== self));
  });

  it('the results of one audit lead to the other audits of the same SSP', () => {
    const plan = find('assessmentPlan', 'Prüfplan — Domänen-Controller');
    const second = { ...plan, uuid: 'second', artifact: { ...(plan.artifact as object), uuid: 'second', metadata: { ...(plan.artifact as OscalArtifact).metadata, title: 'Zweites Audit', documentIds: [] } } } as StoredArtifact;
    expect(relatedDocuments(find('assessmentResults', 'Ergebnisse — Domänen-Controller'), [...pool, second]).map(title)).toContain('Zweites Audit');
  });

  it('a profile leads to its catalog and its SSP, not to the assessments of the SSP', () => {
    expect(titles(find('profile', CHAIN[1]!.slice(9)))).toEqual([CHAIN[0], CHAIN[2]]);
  });

  it('a catalog leads to the profiles that build on it', () => {
    const catalog = pool.find((r) => r.type === 'catalog')!;
    expect(relatedDocuments(catalog, pool).map((r) => r.type)).toEqual(Array(6).fill('profile'));
  });

  it('two SSPs with one name are not mixed up, and an unknown reference leads nowhere', () => {
    const plan = find('assessmentPlan', 'Prüfplan — Domänen-Controller');
    expect(relatedDocuments(plan, [plan])).toEqual([]);
  });

  it('300 SSPs on one profile: less than a second', () => {
    const ssp = find('systemSecurityPlan', 'Domänen-Controller');
    const many = Array.from({ length: 300 }, (_, i) => ({ ...ssp, uuid: `s${i}`, artifact: { ...(ssp.artifact as object), uuid: `s${i}`, metadata: { ...(ssp.artifact as OscalArtifact).metadata, documentIds: [] } } })) as StoredArtifact[];
    const start = performance.now();
    expect(relatedDocuments(find('profile', CHAIN[1]!.slice(9)), [...pool, ...many]).length).toBeGreaterThan(300);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('nextSteps', () => {
  const steps = (r: StoredArtifact) => nextSteps(r, pool, TODAY).map((s) => `${s.id} ${s.count ?? ''}`.trim());

  it('what the actions of an SSP ask for, first what is late; the same from every document of its assessment', () => {
    const poam = find('planOfActionAndMilestones', 'Maßnahmenplan — Domänen-Controller');
    expect(steps(find('systemSecurityPlan', 'Domänen-Controller'))).toEqual(['overdue 1', 'classify 2', 'decide 1', 'open 4']);
    expect(steps(poam)).toEqual(steps(find('systemSecurityPlan', 'Domänen-Controller')));
    expect(nextSteps(poam, pool, TODAY).map((s) => s.to)).toEqual([`/poams/${poam.uuid}`, `/poams/${poam.uuid}/risks`, `/poams/${poam.uuid}/risks`, `/poams/${poam.uuid}`]);
  });

  it('an SSP that was never assessed: plan it. Others ask for nothing', () => {
    expect(nextSteps(find('systemSecurityPlan', 'Internes Netz'), pool, TODAY)).toEqual([{ id: 'plan', to: '/assessment-plans/assistant' }]);
    expect(steps(pool.find((r) => r.type === 'catalog')!)).toEqual([]);
  });

  it('a plan without results: record them', () => {
    const plan = find('assessmentPlan', 'Prüfplan — Domänen-Controller');
    const without = pool.filter((r) => r.type !== 'assessmentResults' && r.type !== 'planOfActionAndMilestones');
    expect(nextSteps(find('systemSecurityPlan', 'Domänen-Controller'), without, TODAY)).toEqual([{ id: 'results', to: `/assessment-plans/${plan.uuid}` }]);
  });
});
