/**
 * Control label rule and control-reference description (todo "Show the control label, not the id").
 * Decision IDs: ADR-0001, ADR-0016 (amended 2026-12-12), ADR-0021. Covers TEST-CTRL-03.
 *
 * Fixture `tests/data/bsi/kernel-labelled-excerpt.json`: two controls copied verbatim from the BSI "Stand der Technik
 * Kernel" sample (CC-BY-SA-4.0, © BSI) in the new upstream form — id `_{uuid}`, positional `label`.
 */
import { describe, it, expect } from 'vitest';
import {
  getControlLabel,
  getControlHeadline,
  describeControlRef,
  controlMatchesSearch,
} from '@/models/controlDisplay';
import {
  indexCatalogControls,
  buildCatalogIndex,
  resolveControl,
  allControlIdOptions,
} from '@/data/catalogResolution';
import type { Control } from '@/models/control';
import type { Catalog } from '@/models/catalog';
import type { StoredArtifact } from '@/data/db';
import { parseOscalUpload } from '@/data/fileIo';
import labelledJson from '../data/bsi/kernel-labelled-excerpt.json';

const base: Control = { id: 'ac-1', title: 'Policy and Procedures' };

function labelled(): StoredArtifact<Catalog> {
  const { record } = parseOscalUpload<Catalog>(JSON.stringify(labelledJson));
  return {
    uuid: record.uuid,
    type: 'catalog',
    origin: 'imported',
    artifact: record.artifact,
  } as StoredArtifact<Catalog>;
}

describe('getControlLabel (ADR-0016 §1, amended)', () => {
  it('falls back to the id without a label prop (old BSI content)', () => {
    expect(getControlLabel({ ...base, id: 'GC.1.2' })).toBe('GC.1.2');
  });

  it('uses the label prop', () => {
    expect(getControlLabel({ ...base, props: [{ name: 'label', value: 'AC-1' }] })).toBe('AC-1');
  });

  it('prefers a label without class over an earlier one with class (NIST sp800-53a labels)', () => {
    const c: Control = {
      ...base,
      props: [
        { name: 'label', value: 'AC-01', class: 'sp800-53a' },
        { name: 'label', value: 'AC-1' },
      ],
    };
    expect(getControlLabel(c)).toBe('AC-1');
  });

  it('takes the first classed label when none is class-less', () => {
    const c: Control = {
      ...base,
      props: [
        { name: 'label', value: 'AC-01', class: 'sp800-53a' },
        { name: 'label', value: 'AC-1x', class: 'other' },
      ],
    };
    expect(getControlLabel(c)).toBe('AC-01');
  });

  it('ignores empty or blank label values', () => {
    expect(getControlLabel({ ...base, props: [{ name: 'label', value: '  ' }] })).toBe('ac-1');
    expect(
      getControlLabel({
        ...base,
        props: [
          { name: 'label', value: '' },
          { name: 'label', value: 'AC-1', class: 'x' },
        ],
      }),
    ).toBe('AC-1');
  });

  it("ignores a `label` prop in a foreign namespace (not OSCAL's label); NIST's own ns counts", () => {
    expect(
      getControlLabel({
        ...base,
        props: [{ name: 'label', value: 'X', ns: 'https://example.org/ns' }],
      }),
    ).toBe('ac-1');
    expect(
      getControlLabel({
        ...base,
        props: [{ name: 'label', value: 'AC-1', ns: 'http://csrc.nist.gov/ns/oscal' }],
      }),
    ).toBe('AC-1');
  });

  it('trims the label', () => {
    expect(getControlLabel({ ...base, props: [{ name: 'label', value: ' AC-1 ' }] })).toBe('AC-1');
  });
});

describe('describeControlRef', () => {
  it('resolved control: shows the label, keeps id and reference', () => {
    const c: Control = { ...base, props: [{ name: 'label', value: 'AC-1' }] };
    expect(describeControlRef('ac-1', c)).toEqual({
      text: 'AC-1',
      id: 'ac-1',
      reference: 'ac-1',
      resolved: true,
    });
  });

  it('alt-identifier reference to an old-form control shows the control id, keeps the reference', () => {
    const c: Control = {
      id: 'SENS.4.1.2',
      title: 'x',
      props: [{ name: 'alt-identifier', value: '0573247f-65f3-4768-9d27-6c9c0f42c6cd' }],
    };
    expect(describeControlRef('_0573247f-65f3-4768-9d27-6c9c0f42c6cd', c)).toEqual({
      text: 'SENS.4.1.2',
      id: 'SENS.4.1.2',
      reference: '_0573247f-65f3-4768-9d27-6c9c0f42c6cd',
      resolved: true,
    });
  });

  it('unresolved reference shows the reference itself', () => {
    expect(describeControlRef('_deadbeef-0000-4000-8000-000000000000', undefined)).toEqual({
      text: '_deadbeef-0000-4000-8000-000000000000',
      id: '_deadbeef-0000-4000-8000-000000000000',
      reference: '_deadbeef-0000-4000-8000-000000000000',
      resolved: false,
    });
  });
});

describe('new BSI form (id `_{uuid}`, label `ASST.1.1`)', () => {
  const catalog = labelled();

  it('headline and typeahead options use the label, not the uuid id', () => {
    const control = indexCatalogControls(catalog.artifact).get(
      '_b3a2e5a0-380a-4770-86e6-ea1d8d586ad7',
    )!;
    expect(getControlHeadline(control)).toBe('ASST.1.1 Verfahren und Regelungen');
    const options = allControlIdOptions(buildCatalogIndex([catalog]));
    expect(options.map((o) => o.label)).toContain('ASST.1.1 Verfahren und Regelungen');
    // id == `_{alt-identifier}`, so each control is offered once
    expect(options).toHaveLength(2);
  });

  it('resolves the reference case-insensitively and describes it by label', () => {
    const index = buildCatalogIndex([catalog]);
    const ref = '_B3A2E5A0-380A-4770-86E6-EA1D8D586AD7';
    const resolved = resolveControl(index, ref);
    expect(describeControlRef(ref, resolved?.control).text).toBe('ASST.1.1');
  });

  it('the control filter matches the label', () => {
    const control = indexCatalogControls(catalog.artifact).get(
      '_28b3c126-8ba5-4fcc-8cb1-84b79f1bff4d',
    )!;
    expect(controlMatchesSearch(control.id, control, 'asst.1.2')).toBe(true);
  });
});
