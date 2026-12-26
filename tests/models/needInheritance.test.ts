/**
 * The protection need goes from the processes to their assets, and to what those run on and where they stand (ADR-0110 §4–§6).
 * Decision IDs: ADR-0001, ADR-0110, ADR-0091. Covers TEST-NEED-02.
 */
import { describe, expect, it } from 'vitest';
import type { Asset } from '@/models/asset';
import type { BusinessProcess, Need } from '@/models/businessProcess';
import { keepLower, keptAssets, needChanges, takeBackKept, withNeedChange } from '@/models/needInheritance';

const asset = (assetId: string, over: Partial<Asset> = {}): Asset => ({ assetId, name: assetId, assetType: 't', description: '', securitySensitivityLevel: 'normal', informationTypes: '', ...over });
const process = (id: string, assets: string[], c?: Need, i?: Need, a?: Need): BusinessProcess => ({
  uuid: `u-${id}`, id, name: id, responsible: '', purpose: '', assets, informationTypes: [],
  needs: Object.fromEntries(Object.entries({ confidentiality: c, integrity: i, availability: a }).filter(([, n]) => n).map(([g, need]) => [g, { need, reason: 'r' }])),
});
const APP = asset('app', { runsOn: 'server' });
const SERVER = asset('server', { locatedIn: 'room', connectedTo: 'switch', usedBy: 'staff' });
const ROOM = asset('room');
const ALL = [APP, SERVER, ROOM, asset('switch'), asset('staff')];
const high = process('P1', ['app'], 'high', 'normal', 'normal');
const byId = (changes: ReturnType<typeof needChanges>) => Object.fromEntries(changes.map((c) => [c.asset.assetId, c]));

describe('needChanges', () => {
  it('follows "runs on" and "located in", not connections and users', () => {
    const found = byId(needChanges(ALL, [high]));
    expect(Object.keys(found)).toEqual(['app', 'server', 'room']);
    expect(found.room).toMatchObject({ kind: 'raise', needs: { confidentiality: 'high', integrity: 'normal', availability: 'normal' }, processes: ['P1'], via: 'server' });
    expect(found.app!.via).toBeUndefined();
  });
  it('takes the highest need of all processes, for each goal, and names those that ask for it', () => {
    const found = byId(needChanges(ALL, [high, process('P2', ['server'], 'normal', 'normal', 'high'), process('P3', ['room'], 'normal', 'normal', 'normal')]));
    expect(found.app!.needs).toEqual({ confidentiality: 'high', integrity: 'normal', availability: 'normal' });
    expect(found.room).toMatchObject({ needs: { confidentiality: 'high', integrity: 'normal', availability: 'high' }, processes: ['P1', 'P2'] });
  });
  it('does not pass on what nobody decided, and knows no unknown asset', () => {
    expect(needChanges(ALL, [process('P1', ['app', 'gone'])])).toEqual([]);
    expect(needChanges(ALL, [process('P1', ['room'], undefined, undefined, 'high')])[0]!.needs).toEqual({ availability: 'high' });
  });
  it('ends when assets name each other', () => {
    const [a, b] = [asset('a', { runsOn: 'b' }), asset('b', { runsOn: 'a, a' })];
    expect(needChanges([a, b], [process('P1', ['a'], 'high', 'high', 'high')]).map((c) => c.asset.assetId)).toEqual(['a', 'b']);
  });
  it('says "through" only when no process names the asset itself', () => {
    expect(byId(needChanges(ALL, [high, process('P2', ['server'], 'high')])).server!.via).toBeUndefined();
  });
  it('is only a detail when the asset is high already, whatever it calls it', () => {
    expect(needChanges([asset('x', { securitySensitivityLevel: 'erhöht' })], [process('P1', ['x'], 'high')])[0]!.kind).toBe('detail');
    expect(needChanges([asset('x')], [process('P1', ['x'], 'normal')])[0]!.kind).toBe('detail');
  });
});

describe('taking a change over', () => {
  it('leaves nothing to propose, and changes the text only when it was not high', () => {
    const next = ALL.map((a) => { const c = needChanges(ALL, [high]).find((x) => x.asset === a); return c ? withNeedChange(c) : a; });
    expect(needChanges(next, [high])).toEqual([]);
    expect(next[2]).toMatchObject({ confidentiality: 'hoch', integrity: 'normal', availability: 'normal', securitySensitivityLevel: 'hoch' });
    const already = asset('x', { securitySensitivityLevel: 'erhöht' });
    expect(withNeedChange(needChanges([already], [process('P1', ['x'], 'high')])[0]!).securitySensitivityLevel).toBe('erhöht');
    const silent = asset('x', { securitySensitivityLevel: '' });
    expect(withNeedChange(needChanges([silent], [process('P1', ['x'], 'normal', 'normal', 'normal')])[0]!).securitySensitivityLevel).toBe('normal');
  });
  it('can lower what no process asks for any more; the text follows when all goals are normal', () => {
    const x = asset('x', { securitySensitivityLevel: 'hoch', confidentiality: 'hoch', integrity: 'hoch', availability: 'normal' });
    const partly = needChanges([x], [process('P1', ['x'], 'normal', 'high', 'normal')])[0]!;
    expect(partly.kind).toBe('lower');
    expect(withNeedChange(partly).securitySensitivityLevel).toBe('hoch');
    expect(withNeedChange(needChanges([x], [process('P1', ['x'], 'normal', 'normal', 'normal')])[0]!).securitySensitivityLevel).toBe('normal');
    const onlyText = needChanges([asset('x', { securitySensitivityLevel: 'erhöht' })], [process('P1', ['x'], 'normal', 'normal', 'normal')])[0]!;
    expect(onlyText.kind).toBe('lower');
    expect(withNeedChange(onlyText).securitySensitivityLevel).toBe('normal');
    const unknown = needChanges([asset('x', { securitySensitivityLevel: 'erhöht' })], [process('P1', ['x'], 'normal')])[0]!;
    expect(unknown.kind).toBe('detail');
    expect(withNeedChange(unknown).securitySensitivityLevel).toBe('erhöht');
    expect(needChanges([x], [])).toEqual([]); // no process needs it: its own business
  });
});

describe('staying lower', () => {
  const keep = (assets: Asset[], id: string, processes: BusinessProcess[]) => { const c = needChanges(assets, processes).find((x) => x.asset.assetId === id)!; return assets.map((a) => (a.assetId === id ? keepLower(c, ' only a mail client ') : a)); };
  const kept = keep(ALL, 'server', [high]);
  it('stops the need at this asset, says why, and needs a reason', () => {
    expect(needChanges(kept, [high]).map((c) => c.asset.assetId)).toEqual(['app', 'room']); // the room gets "normal" by the server
    expect(byId(needChanges(kept, [high])).room).toMatchObject({ kind: 'detail', needs: { confidentiality: 'normal' } });
    expect(keptAssets(kept, [high])).toEqual([{ asset: kept[1], goals: ['confidentiality'], reason: 'only a mail client' }]);
    expect(() => keepLower(needChanges(ALL, [high])[0]!, ' ')).toThrow(expect.objectContaining({ code: 'need-reason-missing' }));
  });
  it('does not count without a reason, as a file may say it', () => {
    const file = ALL.map((a) => (a.assetId === 'server' ? { ...a, needKept: 'confidentiality' } : a));
    expect(byId(needChanges(file, [high])).server!.kind).toBe('raise');
  });
  it('holds for that goal only', () => {
    const again = needChanges(kept, [high, process('P2', ['app'], 'normal', 'normal', 'high')]);
    expect(byId(again).server).toMatchObject({ kind: 'raise', needs: { confidentiality: 'normal', availability: 'high' } });
  });
  it('is no longer listed when no process asks for more, and can be taken back', () => {
    expect(keptAssets(kept, [process('P1', ['app'], 'normal')])).toEqual([]);
    const back = kept.map((a) => (a.assetId === 'server' ? takeBackKept(a) : a));
    expect(byId(needChanges(back, [high])).server!.kind).toBe('raise');
    expect(back[1]).not.toHaveProperty('needReason');
  });
});

it('stays quick with 1,000 assets and 200 processes', () => {
  const assets = Array.from({ length: 1000 }, (_, i) => asset(`A${i}`, i > 0 ? { runsOn: `A${Math.floor(i / 2)}` } : {}));
  const processes = Array.from({ length: 200 }, (_, i) => process(`P${i}`, [`A${999 - i}`, `A${500 - i}`], 'high', 'normal', 'high'));
  const start = performance.now();
  expect(needChanges(assets, processes).length).toBeGreaterThan(200);
  expect(performance.now() - start).toBeLessThan(500);
});
