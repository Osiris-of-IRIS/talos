/**
 * Loading the example documents (ADR-0063 §4): dates move with the day of loading, nothing is added
 * twice, the user's documents are never touched, "replace" resets only the example's own, and a later
 * bootstrap run updates the example SSPs instead of adding others.
 * Decision IDs: ADR-0001, ADR-0063, ADR-0042, ADR-0053. Covers TEST-EXDOC-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import { shiftDocumentDates } from '@/models/documentDates';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { bsiGroups } from '@/features/bootstrap/groupPlans';
import type { TargetObjectCategory } from '@/models/targetObjectCategory';
import { createBlankSsp } from '@/features/ssps/blank';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { AssessmentResults } from '@/models/assessmentResults';

const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const load = async (mode: 'merge' | 'replace', today = '2027-06-01') => storeExampleDocuments(await loadExampleDocuments(today), mode);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('shiftDocumentDates', () => {
  it('moves dates and timestamps by whole days, across month ends and leap days, and nothing else', () => {
    const doc = {
      metadata: { lastModified: '2028-02-28T10:00:00Z', version: '2028-02-28', title: '2028-02-28' },
      results: [{ start: '2027-12-31T08:00:00Z', observations: [{ collected: '2028-01-31T00:00:00Z', description: '2028-01-31' }] }],
      systemCharacteristics: { dateAuthorized: '2028-02-28' },
      risks: [{ deadline: '2028-02-29T23:59:59Z' }],
    };
    const before = structuredClone(doc);
    expect(shiftDocumentDates(doc, 1)).toEqual({
      metadata: { lastModified: '2028-02-29T10:00:00Z', version: '2028-02-28', title: '2028-02-28' },
      results: [{ start: '2028-01-01T08:00:00Z', observations: [{ collected: '2028-02-01T00:00:00Z', description: '2028-01-31' }] }],
      systemCharacteristics: { dateAuthorized: '2028-02-29' },
      risks: [{ deadline: '2028-03-01T23:59:59Z' }],
    });
    expect(doc).toEqual(before);
  });
  it('leaves a value that is no date alone', () => {
    expect(shiftDocumentDates({ start: 'soon', end: null }, 3)).toEqual({ start: 'soon', end: null });
  });
});

describe('storeExampleDocuments', () => {
  it('dates the audits relative to the day of loading', async () => {
    await load('merge', '2031-01-15');
    const dates = (await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll())
      .flatMap((r) => r.artifact.results[0]!.observations!.map((o) => o.collected.slice(0, 10)))
      .sort();
    expect(dates[0]).toBe('2030-12-13');
    expect(dates.at(-1)).toBe('2031-01-02');
  });

  it('adds nothing twice and keeps edits on merge; replace resets the example only', async () => {
    expect(await load('merge')).toEqual({ added: 21, kept: 0, reset: 0 });
    const own = createBlankSsp();
    await sspRepo().create({ uuid: own.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: own });
    const isms = (await sspRepo().getAll()).find((s) => s.artifact.metadata.title === 'ISMS')!;
    await sspRepo().update(isms.uuid, { ...isms.artifact, metadata: { ...isms.artifact.metadata, title: 'Mein ISMS' } });
    await sspRepo().delete((await sspRepo().getAll()).find((s) => s.artifact.metadata.title === 'Internes Netz')!.uuid);

    expect(await load('merge', '2027-07-01')).toEqual({ added: 1, kept: 20, reset: 0 });
    expect((await sspRepo().get(isms.uuid))!.artifact.metadata.title).toBe('Mein ISMS');
    expect(await sspRepo().count()).toBe(7);

    expect(await load('replace')).toEqual({ added: 0, kept: 0, reset: 21 });
    const reset = (await sspRepo().get(isms.uuid))!;
    expect(reset.artifact.metadata.title).toBe('ISMS');
    // Exports of the pristine document carry its own uuid again (ADR-0062).
    expect(reset.versionUuid).toBeUndefined();
    expect(await sspRepo().get(own.uuid)).toBeDefined();
    expect(await sspRepo().count()).toBe(7);
  });

  it('is updated, not duplicated, by a later bootstrap run, keeping what is recorded', async () => {
    await load('merge');
    const before = (await sspRepo().getAll()).find((s) => s.artifact.metadata.title === 'Domänen-Controller')!;
    const controls = before.artifact.controlImplementation.implementedRequirements;
    const r = await applyBootstrapPlans([
      {
        correlationKey: 'asset:S001',
        groups: bsiGroups(
          { uuid: 'server', title: 'Server (Hostsystem)' },
          { uuid: '427da6dd-d744-4b2b-88b7-f0a695f21e14', title: 'IT-Systeme' } as TargetObjectCategory,
          new Map(),
        ),
        systemCharacteristics: { ...before.artifact.systemCharacteristics, systemIds: [] },
        controlImplementation: { description: 'x', implementedRequirements: [{ uuid: 'n1', controlId: controls[0]!.controlId }, { uuid: 'n2', controlId: 'NEW' }] },
      },
    ]);
    // Its groups are the ones the example brought (ADR-0087).
    expect(r).toMatchObject({ created: 0, updated: 1, groupsCreated: 0 });
    expect(await sspRepo().count()).toBe(6);
    const after = (await sspRepo().get(before.uuid))!.artifact;
    expect(after.controlImplementation.implementedRequirements).toHaveLength(controls.length + 1);
    expect(after.controlImplementation.implementedRequirements[0]).toEqual(controls[0]);
    expect(after.systemImplementation.components).toEqual(before.artifact.systemImplementation.components);
  });
});
