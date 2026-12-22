/**
 * BSI's version strategies (ADR-0072): the spelling of `metadata.version` is the strategy; saving a change
 * sets timestamp versions and increases autosemver ones; new documents follow the user's setting.
 * Decision IDs: ADR-0072, ADR-0062, ADR-0001. Covers TEST-DOCVER-02.
 */
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { createBlankProfile } from '@/features/profiles/blank';
import { createBlankSsp } from '@/features/ssps/blank';
import { nextVersion, stampNew, strategyOf, switchStrategy } from '@/models/documentVersion';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { defaultUserSettings } from '@/models/userSettings';

const NOW = '2026-12-22T10:00:00Z';
const OLD = '2020-01-01T00:00:00Z';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('the spelling is the strategy', () => {
  it.each([
    ['2026-12-22T10:00:00Z', 'timestamp'],
    ['2026-12-18T06:16:03.590758+00:00', 'timestamp'],
    ['autosemver-1.0.0', 'autosemver'],
    ['autosemver-12.3.40-draft', 'autosemver'],
    ['1.0.0', 'manual'],
    ['2026.1', 'manual'],
    ['2026-12-22', 'manual'],
    ['autosemver-1.0', 'manual'],
    ['gsmap-oscal-export-v2', 'manual'],
    ['', 'manual'],
    [undefined, 'manual'],
  ] as const)('%s → %s', (version, strategy) => expect(strategyOf(version)).toBe(strategy));
});

describe('switching', () => {
  it.each([
    ['1.0.0', 'timestamp', NOW],
    ['1.4', 'autosemver', 'autosemver-1.4.0'],
    ['1.4.2', 'autosemver', 'autosemver-1.4.2'],
    ['final', 'autosemver', 'autosemver-1.0.0'],
    [OLD, 'autosemver', 'autosemver-1.0.0'],
    ['autosemver-2.1.3', 'manual', '2.1.3'],
    [OLD, 'manual', '1.0.0'],
    ['2026.1', 'manual', '2026.1'],
    ['autosemver-2.1.3', 'autosemver', 'autosemver-2.1.3'],
  ] as const)('%s to %s → %s', (version, to, expected) => expect(switchStrategy(version, to, NOW)).toBe(expected));
});

/** A document of `type` with `body`, versioned autosemver-1.2.3. */
const doc = (body: object) => ({ uuid: 'u', metadata: { title: 'T', version: 'autosemver-1.2.3', oscalVersion: '1.2.3' }, ...body }) as unknown as OscalArtifact;
const ids = (...withIds: string[]) => [{ withIds }];

describe('autosemver: what a change increases', () => {
  const profile = (groups: string[], include: string[], extra: object = {}) =>
    ({ imports: [{ href: '#a', includeControls: ids(...include), ...extra }], merge: { custom: { groups: groups.map((id) => ({ id, title: id })) } } });
  const cdef = (...c: [string, string[]][]) =>
    ({ components: c.map(([uuid, controls]) => ({ uuid, controlImplementations: [{ uuid: 'ci', implementedRequirements: controls.map((controlId) => ({ controlId })) }] })) });
  const ssp = (components: string[], controls: string[], text = '') =>
    ({ systemImplementation: { components: components.map((uuid) => ({ uuid })) }, controlImplementation: { description: text, implementedRequirements: controls.map((controlId) => ({ controlId })) } });
  const plan = (...controls: string[]) => ({ reviewedControls: { controlSelections: [{ includeControls: controls.map((controlId) => ({ controlId })) }] } });
  const results = (...r: [string, string[]][]) => ({ results: r.map(([uuid, f]) => ({ uuid, findings: f.map((x) => ({ uuid: x })) })) });
  const poam = (...items: string[]) => ({ poamItems: items.map((uuid) => ({ uuid })) });

  it.each<[OscalArtifactType, string, object, object, string]>([
    ['profile', 'group added', profile(['g'], ['a']), profile(['g', 'h'], ['a']), '2.0.0'],
    ['profile', 'group replaced', profile(['g'], ['a']), profile(['h'], ['a']), '2.0.0'],
    ['profile', 'control added', profile(['g'], ['a']), profile(['g'], ['a', 'b']), '1.3.0'],
    ['profile', 'control excluded', profile([], ['a']), profile([], ['a'], { excludeControls: ids('a') }), '1.3.0'],
    ['profile', 'order changed', profile(['g', 'h'], ['a', 'b']), profile(['h', 'g'], ['b', 'a']), '1.2.4'],
    ['profile', 'reference resolved', profile([], ['a']), profile([], ['a'], { href: '#b' }), '1.2.4'],
    ['componentDefinition', 'component removed', cdef(['x', ['a']], ['y', []]), cdef(['x', ['a']]), '2.0.0'],
    ['componentDefinition', 'requirement removed', cdef(['x', ['a', 'b']]), cdef(['x', ['a']]), '1.3.0'],
    ['systemSecurityPlan', 'component and requirement', ssp(['x'], ['a']), ssp(['x', 'y'], ['a', 'b']), '2.0.0'],
    ['systemSecurityPlan', 'requirement added', ssp(['x'], ['a']), ssp(['x'], ['a', 'b']), '1.3.0'],
    ['systemSecurityPlan', 'text changed', ssp(['x'], ['a']), ssp(['x'], ['a'], 'new'), '1.2.4'],
    ['assessmentPlan', 'control added', plan('a'), plan('a', 'b'), '1.3.0'],
    ['assessmentResults', 'result added', results(['r', []]), results(['r', []], ['s', []]), '2.0.0'],
    ['assessmentResults', 'finding added', results(['r', []]), results(['r', ['f']]), '1.3.0'],
    ['planOfActionAndMilestones', 'item removed', poam('a', 'b'), poam('a'), '1.3.0'],
    ['planOfActionAndMilestones', 'nothing', poam('a'), poam('a'), '1.2.4'],
  ])('%s: %s', (type, _what, before, after, expected) => {
    expect(nextVersion(type, doc(after), doc(before), NOW)).toBe(`autosemver-${expected}`);
  });

  it('drops -draft, tolerates missing parts, and writes a number just switched to as shown', () => {
    const draft = doc({});
    draft.metadata.version = 'autosemver-1.2.3-draft';
    expect(nextVersion('profile', draft, draft, NOW)).toBe('autosemver-1.2.4');
    const manual = doc({});
    manual.metadata.version = '1.4.2';
    const switched = doc({});
    switched.metadata.version = 'autosemver-1.4.2';
    expect(nextVersion('profile', switched, manual, NOW)).toBe('autosemver-1.4.2');
  });
});

describe('saving', () => {
  async function saved(version: string, change: (p: Profile) => void = () => {}) {
    const p = createBlankProfile();
    p.metadata.version = version;
    p.metadata.lastModified = OLD;
    const repo = ArtifactRepository.forType<Profile>('profile');
    await repo.create({ uuid: p.uuid, type: 'profile', origin: 'user', artifact: p });
    const next = structuredClone(p);
    change(next);
    await repo.update(p.uuid, next);
    return (await repo.get(p.uuid))!.artifact.metadata;
  }

  it('timestamp: version and last-modified are the same new instant', async () => {
    const md = await saved(OLD);
    expect(md.lastModified).not.toBe(OLD);
    expect(md.version).toBe(md.lastModified);
  });

  it('autosemver: increased; manual: unchanged; both get a new last-modified', async () => {
    const auto = await saved('autosemver-1.0.0', (p) => p.imports.push({ href: '#x', includeAll: {} }));
    expect(auto.version).toBe('autosemver-1.1.0');
    const manual = await saved('2026.1');
    expect(manual.version).toBe('2026.1');
    for (const md of [auto, manual]) expect(md.lastModified).not.toBe(OLD);
  });

  it('a new document gets one instant for both', () => {
    const p = createBlankProfile();
    p.metadata.version = p.metadata.lastModified = OLD;
    stampNew(p, NOW);
    expect(p.metadata).toMatchObject({ version: NOW, lastModified: NOW });
    p.metadata.version = 'autosemver-1.0.0';
    stampNew(p, NOW);
    expect(p.metadata.version).toBe('autosemver-1.0.0');
  });
});

describe('new documents follow the setting', () => {
  it.each([createBlankProfile, createBlankComponentDefinition, createBlankSsp])('%o', (create) => {
    const of = (versioning: 'timestamp' | 'autosemver' | 'manual') =>
      applyDocumentDefaults(create() as OscalArtifact, { ...defaultUserSettings(), documents: { versioning } }).metadata;
    expect(of('timestamp').version).toBe(of('timestamp').lastModified);
    expect(of('autosemver').version).toBe('autosemver-1.0.0');
    expect(of('manual').version).toBe('1.0.0');
  });

  it('a version the user typed before the settings were read stays', () => {
    const ssp = createBlankSsp();
    ssp.metadata.version = '7';
    expect(applyDocumentDefaults<SystemSecurityPlan>(ssp, defaultUserSettings()).metadata.version).toBe('7');
  });
});
