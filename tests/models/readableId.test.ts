/**
 * The one rule for naming a control or a group: its label, else its id (ADR-0016 §1, amended
 * 2026-12-19). Labels count in OSCAL's namespace and in BSI's — OSCAL 1.2.3 allows no plain `label` on
 * a profile group, so BSI writes it in its own namespace there and in the catalogs resolved from it.
 * Covers TEST-CTRL-05.
 */
import { describe, it, expect } from 'vitest';
import { getReadableHeadline, getReadableId } from '@/models/readableId';
import { getControlLabel } from '@/models/controlDisplay';
import { pathFor } from '@/models/compliance';

const ID = '_1bc1f4a2-238c-594b-a5d0-db7e2c3bebf6';
const BSI = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces';
const label = (value: string, ns?: string, cls?: string) => ({ name: 'label', value, ...(ns ? { ns } : {}), ...(cls ? { class: cls } : {}) });

describe('getReadableId', () => {
  it('is the label, else the id, else undefined (a group needs no id)', () => {
    expect(getReadableId({ id: ID, props: [label('ASST.1')] })).toBe('ASST.1');
    expect(getReadableId({ id: 'ASST.1' })).toBe('ASST.1');
    expect(getReadableId({ id: ID, props: [label('  ')] })).toBe(ID);
    expect(getReadableId({})).toBeUndefined();
  });

  it.each([BSI, `${BSI}/`, 'https://bsi.bund.de/ns/sdt'])('accepts a label in the BSI namespace %s', (ns) => {
    expect(getReadableId({ id: ID, props: [label('WLAN.1', ns)] })).toBe('WLAN.1');
  });

  it('prefers the OSCAL label, then one without class; ignores other namespaces', () => {
    expect(getReadableId({ id: ID, props: [label('BSI', BSI), label('OSCAL')] })).toBe('OSCAL');
    expect(getReadableId({ id: ID, props: [label('AC-01', undefined, 'sp800-53a'), label('AC-1')] })).toBe('AC-1');
    expect(getReadableId({ id: ID, props: [label('x', 'https://example.org/ns')] })).toBe(ID);
    expect(getReadableId({ id: ID, props: [label('x', `${BSI}.evil.example`)] })).toBe(ID);
  });

  it('is the rule controls use too', () => {
    expect(getControlLabel({ id: ID, title: 'T', props: [label('WLAN.1.1', BSI)] })).toBe('WLAN.1.1');
  });
});

describe('getReadableHeadline', () => {
  it('joins the readable id and the title', () => {
    expect(getReadableHeadline({ id: ID, title: 'Planung', props: [label('WLAN.1', BSI)] })).toBe('WLAN.1 Planung');
    expect(getReadableHeadline({ title: 'Planung' })).toBe('Planung');
  });
});

describe('compliance issue paths', () => {
  it('name a control or group by its label', () => {
    const doc = { catalog: { groups: [{ id: ID, title: 'Planung', props: [label('WLAN.1', BSI)] }, { id: 'ac' }] } };
    expect(pathFor(doc, '/catalog/groups/0/title')[1]).toEqual({ index: 0, hint: 'WLAN.1' });
    expect(pathFor(doc, '/catalog/groups/1/title')[1]).toEqual({ index: 1, hint: 'ac' });
  });
});
