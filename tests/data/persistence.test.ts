/**
 * Asking the browser to keep the workspace when it needs space (ADR-0094): quietly where the browser decides itself, on a click where it
 * asks the user, and only when there is something to keep. Decision IDs: ADR-0001, ADR-0094. Covers TEST-PERSIST-01.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { askToKeep, isKept, keepQuietly } from '@/data/persistence';

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:153.0) Gecko/20100101 Firefox/153.0';
function browser({ kept = false, agrees = true, agent = CHROME } = {}) {
  let now = kept;
  const persist = vi.fn(async () => (now = now || agrees));
  vi.stubGlobal('navigator', { userAgent: agent, storage: { persisted: async () => now, persist } });
  return persist;
}
const something = async () => (await getDb()).put('assets', { assetId: 'A1', name: 'Wiki', assetType: 't' } as never);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.unstubAllGlobals());

describe('at the start', () => {
  it('asks once there is something to keep', async () => {
    const persist = browser();
    await keepQuietly();
    expect(persist).not.toHaveBeenCalled();
    await something();
    await keepQuietly();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await isKept()).toBe(true);
  });
  it('does not ask again when it is kept already', async () => {
    const persist = browser({ kept: true });
    await something();
    await keepQuietly();
    expect(persist).not.toHaveBeenCalled();
  });
  it('leaves it to a click in Firefox, which shows the user a question', async () => {
    const persist = browser({ agent: FIREFOX });
    await something();
    await keepQuietly();
    expect(persist).not.toHaveBeenCalled();
    expect(await askToKeep()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ['cannot do it', { userAgent: CHROME }],
  ['throws', { userAgent: CHROME, storage: { persisted: () => Promise.reject(new Error('x')), persist: () => Promise.reject(new Error('x')) } }],
])('a browser that %s: unknown, and nothing breaks', async (_n, navigator) => {
  vi.stubGlobal('navigator', navigator);
  await something();
  await expect(keepQuietly()).resolves.toBeUndefined();
  expect(await isKept()).toBeNull();
  expect(await askToKeep()).toBe(false);
});
