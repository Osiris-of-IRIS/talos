/**
 * What TALOS requires of a reference to another document (ADR-0067 §3): the same rule for every import
 * of every model. Missing, dangling or possibly-different targets are errors and block the document as
 * a workflow input; a library-only target or several versions of one document are warnings; an absolute
 * URL is accepted. A POA&M's link to its results is no import: only ever a warning. The compliance
 * service reads the workspace once per change, not once per document.
 * Decision IDs: ADR-0001, ADR-0067, ADR-0040.
 * Covers TEST-REF-12.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetComplianceForTests, checkRecordCompliance } from '@/data/complianceCheck';
import { talosRuleFindings } from '@/data/talosRules';
import type { BackMatter, OscalArtifact, OscalArtifactType } from '@/models/oscalBase';

// adr_refs: ["ADR-0067", "ADR-0040"]

const DOC = 'aaaaaaaa-1111-4111-8111-00000000000d';
const R = 'aaaaaaaa-1111-4111-8111-00000000000a';
const md = (title: string, documentId?: string) => ({
  title,
  version: '1',
  oscalVersion: '1.2.3',
  lastModified: '2026-12-22T00:00:00Z',
  ...(documentId ? { documentIds: [{ identifier: documentId }] } : {}),
});
let n = 0;
function doc(type: OscalArtifactType, title: string, documentId?: string): StoredArtifact {
  const uuid = `bbbbbbbb-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  return { uuid, type, origin: 'user', createdAt: '', updatedAt: 't', artifact: { uuid, metadata: md(title, documentId) } };
}

interface Case {
  type: OscalArtifactType;
  target: OscalArtifactType;
  pointer: string;
  body: (href: string) => object;
}
const CASES: Record<string, Case> = {
  'profile import': {
    type: 'profile',
    target: 'catalog',
    pointer: '/profile/imports/0/href',
    body: (href) => ({ imports: [{ href, includeAll: {} }] }),
  },
  'component-definition import': {
    type: 'componentDefinition',
    target: 'componentDefinition',
    pointer: '/component-definition/import-component-definitions/0/href',
    body: (href) => ({ importComponentDefinitions: [{ href }] }),
  },
  'control source of a component': {
    type: 'componentDefinition',
    target: 'catalog',
    pointer: '/component-definition/components/0/control-implementations/0/source',
    body: (source) => ({ components: [{ controlImplementations: [{ source }, { source }] }] }),
  },
  'control source of a capability': {
    type: 'componentDefinition',
    target: 'profile',
    pointer: '/component-definition/capabilities/1/control-implementations/0/source',
    body: (source) => ({ capabilities: [{}, { controlImplementations: [{ source }] }] }),
  },
  'SSP baseline': {
    type: 'systemSecurityPlan',
    target: 'profile',
    pointer: '/system-security-plan/import-profile/href',
    body: (href) => ({ importProfile: { href } }),
  },
  'assessment plan → SSP': {
    type: 'assessmentPlan',
    target: 'systemSecurityPlan',
    pointer: '/assessment-plan/import-ssp/href',
    body: (href) => ({ importSsp: { href } }),
  },
  'assessment results → plan': {
    type: 'assessmentResults',
    target: 'assessmentPlan',
    pointer: '/assessment-results/import-ap/href',
    body: (href) => ({ importAp: { href } }),
  },
  'POA&M → SSP': {
    type: 'planOfActionAndMilestones',
    target: 'systemSecurityPlan',
    pointer: '/plan-of-action-and-milestones/import-ssp/href',
    body: (href) => ({ importSsp: { href } }),
  },
};

function findings(type: OscalArtifactType, body: object, documents: StoredArtifact[], backMatter?: BackMatter) {
  return talosRuleFindings(type, { metadata: md('Referring'), ...body, backMatter }, { documents })
    .filter((f) => f.code.startsWith('reference-'))
    .map(({ pointer, code, severity }) => ({ pointer, code, severity }));
}
const byId: BackMatter = { resources: [{ uuid: R, title: 'Target', documentIds: [{ identifier: DOC }] }] };

describe.each(Object.entries(CASES))('%s', (_name, c) => {
  const run = (documents: StoredArtifact[], backMatter: BackMatter | undefined, href = `#${R}`) =>
    findings(c.type, c.body(href), documents, backMatter);

  it('a stored target is fine; without it, or with an empty reference, it is an error (once per reference)', () => {
    expect(run([doc(c.target, 'Target', DOC)], byId)).toEqual([]);
    expect(run([], byId)).toEqual([{ pointer: c.pointer, code: 'reference-unresolved', severity: 'error' }]);
    expect(run([], undefined, '')).toEqual([{ pointer: c.pointer, code: 'reference-empty', severity: 'error' }]);
  });

  it('a document of another type does not count', () => {
    const other = c.target === 'assessmentPlan' ? 'assessmentResults' : 'assessmentPlan';
    expect(run([doc(other, 'Target', DOC)], byId)).toMatchObject([{ code: 'reference-unresolved' }]);
  });

  it('several versions of one document: a warning; documents that only share a title: an error', () => {
    const versions = [doc(c.target, 'Target', DOC), doc(c.target, 'Target v2', DOC)];
    expect(run(versions, byId)).toEqual([{ pointer: c.pointer, code: 'reference-ambiguous', severity: 'warning' }]);
    const strangers = [doc(c.target, 'Target'), doc(c.target, 'Target')];
    const byTitle: BackMatter = { resources: [{ uuid: R, title: 'Target' }] };
    expect(run(strangers, byTitle)).toMatchObject([{ severity: 'error' }]);
  });

  it('an absolute URL is accepted, not fetched', () => {
    const url: BackMatter = { resources: [{ uuid: R, title: 'Elsewhere', rlinks: [{ href: 'https://example.org/x.json' }] }] };
    expect(run([], url)).toEqual([]);
  });
});

describe('special cases', () => {
  it('two forms of one document that share the title (BSI: profile and resolved catalog) are a warning', () => {
    const both = [doc('profile', 'Target', DOC), doc('catalog', 'Target', DOC)];
    const byTitle: BackMatter = { resources: [{ uuid: R, title: 'Target' }] };
    expect(findings('componentDefinition', CASES['control source of a component']!.body(`#${R}`), both, byTitle)).toMatchObject([
      { code: 'reference-ambiguous', severity: 'warning' },
    ]);
  });

  it('results do not accept a plan by title: the user confirms it', () => {
    const byTitle: BackMatter = { resources: [{ uuid: R, title: 'Target' }] };
    expect(findings('assessmentResults', { importAp: { href: `#${R}` } }, [doc('assessmentPlan', 'Target')], byTitle)).toMatchObject([
      { code: 'reference-unresolved', severity: 'error' },
    ]);
  });

  it('the link of a POA&M to its results is no import: a warning; without import-ssp nothing is required', () => {
    const poam = { metadata: { ...md('P'), links: [{ href: 'https://a.org' }, { href: `#${R}`, rel: 'source' }] } };
    expect(findings('planOfActionAndMilestones', poam, [], byId)).toEqual([
      { pointer: '/plan-of-action-and-milestones/metadata/links/1/href', code: 'reference-unresolved', severity: 'warning' },
    ]);
  });

  it('names the reference by its resource title, else as written', () => {
    const at = (backMatter?: BackMatter) =>
      talosRuleFindings('profile', { metadata: md('P'), imports: [{ href: `#${R}` }], backMatter }, { documents: [] }).find((f) =>
        f.code.startsWith('reference-'),
      )?.params;
    expect(at(byId)).toEqual({ name: 'Target' });
    expect(at()).toEqual({ name: `#${R}` });
  });

  it('a catalog references nothing', () => {
    expect(findings('catalog', {}, [])).toEqual([]);
  });
});

describe('in the compliance service', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    _resetComplianceForTests();
  });
  const store = (type: OscalArtifactType, r: StoredArtifact) =>
    ArtifactRepository.forType(type).create({ uuid: r.uuid, type, origin: 'user', artifact: r.artifact });
  const profile = (i: number): StoredArtifact<OscalArtifact> => {
    const p = doc('profile', `P${i}`) as StoredArtifact<OscalArtifact>;
    p.artifact = { ...p.artifact, imports: [{ href: `#${R}`, includeAll: {} }], backMatter: byId } as OscalArtifact;
    return p;
  };

  it('a profile follows the workspace: usable with its catalog, blocked once the catalog is gone', async () => {
    const catalog = doc('catalog', 'Target', DOC);
    await store('catalog', catalog);
    const p = profile(1);
    expect((await checkRecordCompliance(p)).status).toBe('compliant');
    await ArtifactRepository.forType('catalog').delete(catalog.uuid);
    expect((await checkRecordCompliance(p)).status).toBe('non-compliant');
  });

  it('checking a list reads the workspace once, and again after a change', async () => {
    await store('catalog', doc('catalog', 'Target', DOC));
    const read = vi.spyOn(ArtifactRepository.prototype, 'getAll');
    for (let i = 0; i < 20; i++) await checkRecordCompliance(profile(i));
    expect(read.mock.calls.length).toBeLessThanOrEqual(2); // catalogs, profiles
    await store('catalog', doc('catalog', 'Other'));
    await checkRecordCompliance(profile(21));
    expect(read.mock.calls.length).toBeGreaterThan(2);
    read.mockRestore();
  });
});
