/**
 * How far SSPs cover the controls of another standard (ADR-0073 §3): the level per relationship and status, several
 * targets, entries and SSPs, controls that are gone, matching by UUID, and BSI-sized input.
 * Decision IDs: ADR-0001, ADR-0073, ADR-0055, ADR-0034. Covers TEST-MAPUSE-03.
 */
import { describe, expect, it } from 'vitest';
import { buildCatalogIndex } from '@/data/catalogResolution';
import { computeCoverage, controlStatuses, type CoverageLevel } from '@/features/mappings/mappingCoverage';
import type { MappingItem } from '@/models/mappingCollection';
import { catalogRecord, control, item, mappingRecord, sspRecord, uuidOf } from '../data/mappingFixtures';

const id = (n: number) => `_${uuidOf(n)}`;
const index = buildCatalogIndex([
  catalogRecord([control('A.1', 1), control('A.2', 2), control('A.3', 3), control('W.1', 8, 'withdrawn')]),
]);
const T1 = item('A.1', 1);
const T2 = item('A.2', 2);

type Entry = [relationship: string, targets: MappingItem[]];
/** The coverage of one source control with these entries, given the status of controls per SSP. */
function cover(entries: Entry[], ...ssps: Record<number, string>[]) {
  const mapping = mappingRecord(entries.map(([rel, targets]) => ['5.1', rel, targets]));
  const records = ssps.map((s, i) => sspRecord(`s${i}`, Object.fromEntries(Object.entries(s).map(([n, state]) => [id(Number(n)), state]))));
  return computeCoverage(mapping.artifact, index, controlStatuses(records, index));
}
const level = (entries: Entry[], ...ssps: Record<number, string>[]): CoverageLevel => cover(entries, ...ssps).controls[0]!.level;

describe('one entry', () => {
  it.each<[string, CoverageLevel]>([
    ['equal-to', 'full'],
    ['equivalent-to', 'full'],
    ['subset-of', 'broader'],
    ['superset-of', 'partial'],
    ['intersects-with', 'partial'],
    ['something-else', 'partial'],
  ])('all targets implemented, %s: %s', (relationship, expected) => {
    expect(level([[relationship, [T1, T2]]], { 1: 'implemented', 2: 'alternative' })).toBe(expected);
  });

  it.each<[string, Record<number, string>, CoverageLevel]>([
    ['one of two implemented', { 1: 'implemented', 2: 'planned' }, 'partial'],
    ['one of two in no SSP', { 1: 'implemented' }, 'partial'],
    ['partly implemented', { 1: 'partial', 2: 'planned' }, 'partial'],
    ['planned only', { 1: 'planned' }, 'open'],
    ['no status', { 1: '' }, 'open'],
    ['in no SSP', { 3: 'implemented' }, 'not-in-ssp'],
    ['not applicable drops out', { 1: 'implemented', 2: 'not-applicable' }, 'full'],
    ['all not applicable', { 1: 'not-applicable', 2: 'not-applicable' }, 'not-applicable'],
    ['one not applicable, one in no SSP', { 1: 'not-applicable' }, 'not-in-ssp'],
  ])('%s', (_, status, expected) => {
    expect(level([['equal-to', [T1, T2]]], status)).toBe(expected);
  });
});

describe('several SSPs', () => {
  it.each<[string, string, CoverageLevel]>([
    ['implemented', 'planned', 'open'],
    ['implemented', '', 'open'],
    ['implemented', 'partial', 'partial'],
    ['implemented', 'not-applicable', 'full'],
    ['implemented', 'alternative', 'full'],
  ])('the least complete counts: %s and %s', (a, b, expected) => {
    expect(level([['equal-to', [T1]]], { 1: a }, { 1: b })).toBe(expected);
  });

  it('names the SSPs behind a target', () => {
    const [target] = cover([['equal-to', [T1]]], { 1: 'implemented' }, { 1: 'planned' }).controls[0]!.entries[0]!.targets;
    expect(target).toMatchObject({ name: 'A.1', status: 'planned' });
    expect(target!.ssps.map((s) => [s.title, s.bucket])).toEqual([['SSP s0', 'implemented'], ['SSP s1', 'planned']]);
  });
});

describe('several entries', () => {
  it('the best counts', () => {
    expect(level([['subset-of', [T1]], ['equal-to', [T2]]], { 1: 'implemented', 2: 'implemented' })).toBe('full');
    expect(level([['subset-of', [T1]], ['equal-to', [T2]]], { 1: 'implemented', 2: 'planned' })).toBe('broader');
    expect(level([['equal-to', [T1]], ['equal-to', [T2]]], { 1: 'not-applicable', 2: 'planned' })).toBe('open');
  });
});

describe('controls that ask nothing any more', () => {
  it('a withdrawn target, or one missing in the named catalog, is not implemented', () => {
    const c = cover([['equal-to', [T1, item('W.1', 8)]], ['equal-to', [T2, item('A.1', 99)]]], { 1: 'implemented', 2: 'implemented', 8: 'implemented' });
    expect(c.controls[0]!.level).toBe('partial');
    // 'A.1' is the label of another control today: that one's status does not count
    expect(c.controls[0]!.entries.map((e) => e.targets[1]!.status)).toEqual(['gone', 'gone']);
  });

  it('is not claimed when the catalog is not there, nor for a statement', () => {
    const mapping = mappingRecord([['5.1', 'equal-to', [T1, { type: 'statement', idRef: 'A.1_stm' }]]]);
    const none = buildCatalogIndex([]);
    const targets = computeCoverage(mapping.artifact, none, controlStatuses([], none)).controls[0]!.entries[0]!.targets;
    expect(targets.map((t) => t.status)).toEqual(['not-in-ssp', 'not-in-ssp']);
    const known = computeCoverage(mapping.artifact, index, controlStatuses([], index)).controls[0]!.entries[0]!.targets;
    expect(known[1]!.status).toBe('not-in-ssp');
  });
});

it("never takes another catalog's control for the target because the old id is the same", () => {
  const mapping = mappingRecord([['8.9', 'equal-to', [item('KONF.2.2', 1)]]]);
  const ssp = sspRecord('s', { 'KONF.2.2': 'implemented' });
  expect(computeCoverage(mapping.artifact, index, controlStatuses([ssp], index)).controls[0]!.level).toBe('not-in-ssp');
});

it('finds an SSP requirement written with an id whose control has the alt-identifier', () => {
  const catalog = catalogRecord([{ ...control('A.1', 1), id: 'A.1' }]);
  const own = buildCatalogIndex([catalog]);
  const statuses = controlStatuses([sspRecord('s', { 'A.1': 'implemented' })], own);
  expect(computeCoverage(mappingRecord([['5.1', 'equal-to', [item('OLD', 1)]]]).artifact, own, statuses).controls[0]!.level).toBe('full');
});

it('counts: no counterpart is what no entry relates; percentages leave it out', () => {
  const mapping = mappingRecord(
    [['1', 'equal-to', [T1]], ['2', 'subset-of', [T1]], ['3', 'equal-to', [T2]], ['4', 'no-relationship', [T1]]],
    { unmapped: ['5', '1', '5'] },
  );
  const c = computeCoverage(mapping.artifact, index, controlStatuses([sspRecord('s', { [id(1)]: 'implemented' })], index));
  expect(c.mapped).toBe(3);
  expect(c.counts).toEqual({ full: 1, broader: 1, partial: 0, open: 0, 'not-in-ssp': 1, 'not-applicable': 0, 'no-counterpart': 2 });
  expect(c.controls.filter((x) => x.level === 'no-counterpart').map((x) => x.source.name)).toEqual(['4', '5']);
});

it("BSI's size (1,200 entries, 6,000 without counterpart, 90 SSPs) within a second", () => {
  const controls = Array.from({ length: 1000 }, (_, i) => control(`C.${i}`, i + 1));
  const big = buildCatalogIndex([catalogRecord(controls)]);
  const mapping = mappingRecord(
    Array.from({ length: 1200 }, (_, i) => [`S${i % 800}`, 'subset-of', [item(`C.${i % 1000}`, (i % 1000) + 1)]]),
    { unmapped: Array.from({ length: 6000 }, (_, i) => `U${i}`) },
  );
  const ssps = Array.from({ length: 90 }, (_, s) => sspRecord(`s${s}`, Object.fromEntries(controls.slice(0, 200).map((c) => [c.id, 'implemented']))));
  const start = performance.now();
  const c = computeCoverage(mapping.artifact, big, controlStatuses(ssps, big));
  expect(performance.now() - start).toBeLessThan(1000);
  expect([c.mapped, c.counts['no-counterpart']]).toEqual([800, 6000]);
});

describe('what an SSP says is not all (ADR-0098 §5)', () => {
  const mapping = mappingRecord([['5.1', 'equal-to', [T1]]]);
  const coverage = (record: ReturnType<typeof sspRecord>, failed?: (ssp: string, control: string) => boolean) => computeCoverage(mapping.artifact, index, controlStatuses([record], index, failed)).controls[0]!;

  it('a control that failed the last audit is covered partly at most', () => {
    const record = sspRecord('s', { [id(1)]: 'implemented' });
    expect(coverage(record).level).toBe('full');
    expect(coverage(record, (ssp, control) => ssp === 's' && control === id(1))).toMatchObject({ level: 'partial', entries: [{ targets: [{ status: 'failed' }] }] });
  });

  it('"alternative" beside "partial" is partial', () => {
    const record = sspRecord('s', { [id(1)]: 'alternative' });
    const [requirement] = record.artifact.controlImplementation.implementedRequirements;
    requirement!.byComponents!.push({ uuid: 'x', componentUuid: 'd', description: 'x', implementationStatus: { state: 'partial' } });
    expect(coverage(record).level).toBe('partial');
  });
});
