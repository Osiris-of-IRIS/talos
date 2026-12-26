/**
 * Business processes and what TALOS proposes for them (ADR-0110 §1–§3): file format, order, what is missing, the need that follows from the
 * information types. Decision IDs: ADR-0001, ADR-0110. Covers TEST-NEED-01.
 */
import { describe, expect, it } from 'vitest';
import {
  byOrder,
  informationKey,
  mergeProcessData,
  missingIn,
  parseProcessData,
  parseProcessesCsv,
  proposedNeed,
  serializeProcessesCsv,
  withCsvProcesses,
  type BusinessProcess,
  type InformationRating,
} from '@/models/businessProcess';

const process = (over: Partial<BusinessProcess> = {}): BusinessProcess => ({
  uuid: 'u1', id: 'P1', name: 'Sales', responsible: 'Head of sales', purpose: 'Sells', assets: ['A1'], informationTypes: ['Customers'],
  needs: { confidentiality: { need: 'high', reason: 'Law' }, integrity: { need: 'normal', reason: '' }, availability: { need: 'normal', reason: '' } }, ...over,
});
const rating = (name: string, impact: InformationRating['impact']): InformationRating => ({ key: informationKey(name), name, impact });
const ratings = (...list: InformationRating[]) => new Map(list.map((r) => [r.key, r]));

describe('the need TALOS proposes', () => {
  const p = process({ informationTypes: ['Customers', 'Orders'] });
  it('is high for moderate and high information, per goal', () => {
    const known = ratings(rating('customers ', { confidentiality: 'moderate', integrity: 'low', availability: 'low' }), rating('Orders', { confidentiality: 'low', integrity: 'high', availability: 'low' }));
    expect(proposedNeed(p, known)).toEqual({ confidentiality: { need: 'high', from: ['Customers'] }, integrity: { need: 'high', from: ['Orders'] }, availability: { need: 'normal', from: ['Customers', 'Orders'] } });
  });
  it('is normal only when every type is rated; one high type is enough for high', () => {
    const known = ratings(rating('Customers', { confidentiality: 'high', integrity: 'low' }));
    expect(proposedNeed(p, known)).toEqual({ confidentiality: { need: 'high', from: ['Customers'] } });
  });
  it('is nothing without information types', () => expect(proposedNeed(process({ informationTypes: [] }), new Map())).toEqual({}));
});

describe('what is missing', () => {
  it('is nothing for a complete one', () => expect(missingIn(process())).toEqual([]));
  it('names what BSI asks for, and a high need without a reason', () => {
    expect(missingIn(process({ responsible: ' ', purpose: '', assets: [], needs: { confidentiality: { need: 'high', reason: ' ' } } }))).toEqual(['responsible', 'purpose', 'assets', 'need', 'reason']);
  });
});

it('puts the own order first, then a high need, then the id', () => {
  const normal = { confidentiality: { need: 'normal' as const, reason: '' } };
  const list = [process({ id: 'P10', needs: normal }), process({ id: 'P2', needs: normal }), process({ id: 'P9' }), process({ id: 'Z', needs: normal, order: 1 })];
  expect(byOrder(list).map((p) => p.id)).toEqual(['Z', 'P9', 'P2', 'P10']);
});

describe('CSV', () => {
  it('goes out and comes back', () => {
    const p = process({ purpose: 'Sells, "well"\nand fast', order: 2, assets: ['A1', 'A2'] });
    expect(parseProcessesCsv(serializeProcessesCsv([p]))).toEqual([{ ...p, uuid: expect.any(String) }]);
  });
  it('takes the words of both languages, leaves out what is empty, and is careful with others', () => {
    const [p] = parseProcessesCsv('id,name,confidentiality,integrity,availability,order\nP1,Sales,hoch,Normal,sehr hoch,x\n');
    expect(p!.needs).toEqual({ confidentiality: { need: 'high', reason: '' }, integrity: { need: 'normal', reason: '' }, availability: { need: 'high', reason: '' } });
    expect(p!.order).toBeUndefined();
    expect(parseProcessesCsv('id,name\nP1,Sales\n')[0]!.needs).toEqual({});
  });
  it('refuses a row without id or name, and an id used twice', () => {
    expect(() => parseProcessesCsv('id,name\nP1,\n')).toThrow(expect.objectContaining({ code: 'csv-field-missing' }));
    expect(() => parseProcessesCsv('id,name\nP1,a\nP1,b\n')).toThrow(expect.objectContaining({ code: 'process-id-twice' }));
  });
  it('changes the ones with the same id, keeps the others, and says how many', () => {
    const { processes, added, changed } = withCsvProcesses([process(), process({ uuid: 'u2', id: 'P2' })], [process({ uuid: 'x', name: 'New' }), process({ uuid: 'y', id: 'P3' })]);
    expect(processes.map((p) => [p.uuid, p.id, p.name])).toEqual([['u1', 'P1', 'New'], ['u2', 'P2', 'Sales'], ['y', 'P3', 'Sales']]);
    expect([added, changed]).toEqual([1, 1]);
  });
});

describe('the file of the environment', () => {
  const data = { processes: [process()], ratings: [rating('Customers', { confidentiality: 'high' })] };
  it('comes back as it was', () => expect(parseProcessData(JSON.stringify(data))).toEqual(data));
  it('refuses what is no list of processes', () => {
    for (const bad of ['{}', 'x', '{"processes":[{"id":"P1"}],"ratings":[]}', '{"processes":[],"ratings":[null]}']) expect(() => parseProcessData(bad)).toThrow();
  });
  it('drops values it does not know instead of storing them', () => {
    const odd = { processes: [{ uuid: 'u', id: 'P', name: 'N', needs: { confidentiality: { need: 'huge' }, x: 1 }, assets: ['a', 3] }], ratings: [{ name: 'T', impact: { integrity: 'odd', availability: 'low' } }] };
    expect(parseProcessData(JSON.stringify(odd))).toEqual({
      processes: [{ uuid: 'u', id: 'P', name: 'N', responsible: '', purpose: '', assets: ['a'], informationTypes: [], needs: {} }],
      ratings: [{ key: 't', name: 'T', impact: { availability: 'low' } }],
    });
  });
  it('merges by adding what is missing, by uuid or id; replacing takes the new ones only', () => {
    const own = { processes: [process({ name: 'Mine' })], ratings: [rating('Customers', { confidentiality: 'low' })] };
    const other = { processes: [process({ uuid: 'other' }), process({ uuid: 'u2', id: 'P2' })], ratings: [...data.ratings, rating('Orders', {})] };
    const merged = mergeProcessData(own, other, 'merge');
    expect(merged.processes.map((p) => p.name)).toEqual(['Mine', 'Sales']);
    expect(merged.ratings.map((r) => [r.name, r.impact.confidentiality])).toEqual([['Customers', 'low'], ['Orders', undefined]]);
    expect(mergeProcessData(own, other, 'replace')).toEqual(other);
  });
});
