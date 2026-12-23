/**
 * What the homepage shows, as pure rules (ADR-0081): the view for a workspace and a setting, the one next step, and the
 * documents to continue with. Decision IDs: ADR-0001, ADR-0081. Covers TEST-HOME-01.
 */
import { describe, expect, it } from 'vitest';
import { homeView } from '@/app/home/homeView';
import { nextStep, type StepFacts } from '@/app/home/nextStep';
import { recentDocuments } from '@/app/home/recentDocuments';
import type { StoredArtifact } from '@/data/db';

describe('homeView', () => {
  const some = { catalog: 1 };
  it.each([
    ['auto', {}, 0, 'start'],
    ['path', {}, 0, 'start'],
    ['state', {}, 0, 'start'],
    ['auto', {}, 3, 'path'],
    ['auto', some, 0, 'path'],
    // Without an SSP there is no state to show.
    ['state', some, 0, 'path'],
    ['auto', { systemSecurityPlan: 1 }, 0, 'state'],
    ['path', { systemSecurityPlan: 1 }, 0, 'path'],
    ['state', { systemSecurityPlan: 1 }, 0, 'state'],
  ] as const)('%s with %o and %i assets → %s', (setting, counts, assets, view) => {
    expect(homeView(setting, counts, assets)).toBe(view);
  });
});

describe('nextStep', () => {
  const done: StepFacts = {
    counts: { catalog: 1, profile: 1, systemSecurityPlan: 2, assessmentPlan: 1, assessmentResults: 1 },
    assets: 5,
    figures: { implemented: 10, total: 10, assessed: 10, required: 10, open: 0, overdue: 0, unplanned: 0 },
  };
  const but = (changes: { counts?: object; assets?: number; figures?: object }): StepFacts => ({
    counts: { ...done.counts, ...changes.counts },
    assets: changes.assets ?? done.assets,
    figures: { ...done.figures!, ...changes.figures },
  });
  it.each([
    ['library', but({ counts: { catalog: 0, profile: 0 } }), undefined, '/library'],
    ['assets', but({ counts: { systemSecurityPlan: 0 }, assets: 0 }), undefined, '/assets'],
    ['bootstrap', but({ counts: { systemSecurityPlan: 0 } }), 5, '/bootstrap'],
    ['overdue', but({ figures: { open: 4, overdue: 3 } }), 3, '/poams'],
    ['unplanned', but({ figures: { unplanned: 2 } }), 2, '/assessment-results'],
    ['plan', but({ counts: { assessmentPlan: 0 } }), undefined, '/assessment-plans/assistant'],
    ['results', but({ counts: { assessmentResults: 0 } }), undefined, '/assessment-plans'],
    ['open', but({ figures: { open: 4 } }), 4, '/poams'],
    ['implement', but({ figures: { implemented: 7 } }), 3, '/ssps'],
    ['assess', but({ figures: { assessed: 6 } }), 4, '/assessment-plans/assistant'],
    ['done', done, undefined, '/dashboard'],
  ] as const)('%s', (id, facts, count, to) => {
    expect(nextStep(facts)).toEqual({ id, to, ...(count === undefined ? {} : { count }) });
  });

  it('puts what is late before everything else', () => {
    expect(nextStep(but({ counts: { catalog: 0, profile: 0, assessmentPlan: 0 }, figures: { overdue: 1, open: 9, unplanned: 4, implemented: 0 } }))?.id).toBe('overdue');
  });
  it('waits for the figures instead of guessing', () => {
    expect(nextStep({ ...done, figures: null })).toBeNull();
    // What the counts alone say does not wait.
    expect(nextStep({ ...but({ counts: { systemSecurityPlan: 0 } }), figures: null })?.id).toBe('bootstrap');
  });
});

describe('recentDocuments', () => {
  const doc = (uuid: string, createdAt: string, updatedAt = createdAt) => ({ uuid, createdAt, updatedAt }) as StoredArtifact;
  it('takes the last changed ones, before documents that were only loaded', () => {
    const records = [doc('loaded', '2027-03-09'), doc('old', '2027-01-01', '2027-01-02'), doc('new', '2027-01-01', '2027-03-01')];
    expect(recentDocuments(records)).toEqual({ edited: true, documents: [records[2], records[1], records[0]] });
  });
  it('says so when nothing was changed yet, and shows at most five', () => {
    const records = Array.from({ length: 8 }, (_, i) => doc(`d${i}`, `2027-01-0${i + 1}`));
    const { edited, documents } = recentDocuments(records);
    expect(edited).toBe(false);
    expect(documents.map((d) => d.uuid)).toEqual(['d7', 'd6', 'd5', 'd4', 'd3']);
  });
  it('does not touch the list it is given', () => {
    const records = [doc('a', '2027-01-01'), doc('b', '2027-01-02')];
    recentDocuments(records);
    expect(records.map((r) => r.uuid)).toEqual(['a', 'b']);
  });
});
