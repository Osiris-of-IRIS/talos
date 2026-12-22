/**
 * Controls of other standards related to a catalog's controls (ADR-0073 §1–§2): matched by alt-identifier, by a plain
 * id only in the catalog the mapping names, never by label; from both sides; a UUID is named through any catalog.
 * Decision IDs: ADR-0001, ADR-0073, ADR-0071. Covers TEST-MAPUSE-01.
 */
import { describe, expect, it } from 'vitest';
import { buildCatalogIndex } from '@/data/catalogResolution';
import { mappingNames, relatedControls, relatedTo } from '@/data/mappingRelations';
import { resolveMappings } from '@/data/mappingResolution';
import { CATALOG_UUID, catalogRecord, control, item, mappingRecord, uuidOf } from './mappingFixtures';

const SECOND = '77777777-0000-4000-8000-000000000002';

describe('relatedControls', () => {
  it('finds a control by alt-identifier in a catalog the mapping does not name', () => {
    const other = catalogRecord([control('A.1', 1)], SECOND);
    const mapping = mappingRecord([['5.1', 'subset-of', [item('OLD.1', 1)]]]);
    const related = relatedControls([mapping], buildCatalogIndex([other]), SECOND);
    expect(relatedTo(related, other.artifact.controls![0]!)).toEqual([
      { mappingUuid: mapping.uuid, idRef: '5.1', name: '5.1', relationship: 'subset-of', direction: 'to-this' },
    ]);
  });

  it('a plain id counts only in the named catalog', () => {
    const mapping = mappingRecord([['5.1', 'equal-to', [item('AC-1')]]]);
    const named = catalogRecord([{ id: 'AC-1', title: 'Named' }]);
    const stranger = catalogRecord([{ id: 'AC-1', title: 'Stranger' }], SECOND);
    const index = buildCatalogIndex([named, stranger]);
    expect(relatedTo(relatedControls([mapping], index, CATALOG_UUID), named.artifact.controls![0]!)).toHaveLength(1);
    expect(relatedTo(relatedControls([mapping], index, SECOND), stranger.artifact.controls![0]!)).toEqual([]);
  });

  it("an old id that is another control's id or label today finds neither", () => {
    const catalog = catalogRecord([
      { id: 'KONF.2.2', title: 'Same id, other control' },
      { id: 'x', title: 'Same label', props: [{ name: 'label', value: 'KONF.2.2' }] },
    ]);
    const related = relatedControls([mappingRecord([['8.9', 'subset-of', [item('KONF.2.2', 1)]]])], buildCatalogIndex([catalog]), CATALOG_UUID);
    for (const c of catalog.artifact.controls!) expect(relatedTo(related, c)).toEqual([]);
  });

  it('works from the source side, leaves out "no relationship", lists a pair once', () => {
    const catalog = catalogRecord([control('A.1', 1)]);
    const mapping = mappingRecord([]);
    const source = item('S', 1);
    mapping.artifact.mappings[0]!.maps = [
      { uuid: 'm1', relationship: 'superset-of', sources: [source], targets: [item('T.1'), item('T.1')] },
      { uuid: 'm2', relationship: 'no-relationship', sources: [source], targets: [item('T.2')] },
    ];
    const related = relatedControls([mapping], buildCatalogIndex([catalog]), CATALOG_UUID);
    expect(relatedTo(related, catalog.artifact.controls![0]!)).toMatchObject([{ name: 'T.1', relationship: 'superset-of', direction: 'from-this' }]);
  });
});

it('names a UUID through any catalog, before a label in the named one', () => {
  const named = catalogRecord([{ id: 'y', title: 'Wrong', props: [{ name: 'label', value: 'OLD.1' }] }]);
  const other = catalogRecord([control('NEW.1', 1)], SECOND);
  const [m] = resolveMappings(mappingRecord([['5.1', 'subset-of', [item('OLD.1', 1)]]]).artifact, buildCatalogIndex([named, other]));
  expect(m!.rows[0]!.targets[0]).toMatchObject({ name: 'NEW.1', foundBy: 'elsewhere', key: `_${uuidOf(1)}` });
});

it('adds the version to a title only when two mappings share it', () => {
  const a = mappingRecord([], { uuid: 'a', title: 'ISO', version: '1' });
  const b = mappingRecord([], { uuid: 'b', title: 'ISO', version: '2' });
  const c = mappingRecord([], { uuid: 'c', title: 'NIST' });
  expect([...mappingNames([a, b, c]).values()]).toEqual(['ISO (1)', 'ISO (2)', 'NIST']);
});
