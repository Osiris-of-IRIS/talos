/**
 * User-settings store (ADR-0041): load (defaults / stored / legacy v0 + localStorage theme
 * migration / invalid stored record / unreadable IndexedDB), live updates to subscribers,
 * refused invalid changes, file import (all-or-nothing) and export, structured logs and metrics.
 * Decision IDs: ADR-0001, ADR-0041, ADR-0004, ADR-0020, ADR-0033.
 * Covers TEST-USET-02.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import {
  _resetUserSettingsForTests,
  exportUserSettingsFile,
  getUserSettings,
  getUserSettingsSnapshot,
  getUserSettingsStats,
  importUserSettingsFile,
  loadUserSettings,
  subscribeUserSettings,
  updateUserSettings,
  LEGACY_THEME_STORAGE_KEY,
} from '@/data/userSettingsStore';
import { logger } from '@/shared/logger';
import { parseUserSettingsFile } from '@/models/userSettings';

const DIR = resolve(__dirname, 'settings');
const read = (name: string) => readFileSync(join(DIR, name), 'utf-8');

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  localStorage.clear();
});

function lastLog() {
  return logger.getBuffer().at(-1)!;
}

describe('load', () => {
  it('empty database → defaults, loaded, nothing written', async () => {
    const s = await loadUserSettings();
    expect(s.language).toBe('de');
    expect(s.ssp.seedThisSystemComponent).toBe(true);
    expect(getUserSettingsSnapshot().loaded).toBe(true);
    expect(await (await getDb()).get('settings', 'app')).toBeUndefined();
    expect(getUserSettingsStats().loads).toBe(1);
  });

  it('migrates a legacy v0 row and the localStorage theme to v1, persists it and removes the legacy key', async () => {
    await (await getDb()).put('settings', {
      key: 'app',
      language: 'en',
      theme: 'light',
      creatorName: 'Jane',
      creatorEmail: 'jane@example.org',
      creatorUuid: '6b1c5a0e-2f3d-4c8a-9e7b-1a2b3c4d5e6f',
    });
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, 'dark');
    const s = await loadUserSettings();
    expect(s).toEqual({
      version: 1,
      language: 'en',
      theme: 'dark',
      creator: { name: 'Jane', email: 'jane@example.org', uuid: '6b1c5a0e-2f3d-4c8a-9e7b-1a2b3c4d5e6f' },
      ssp: { seedThisSystemComponent: true },
      assessment: { currentForMonths: 12 },
      expert: { showOscalDetails: false },
      documents: { versioning: 'timestamp' },
      views: { homepage: 'auto', sidePanel: true },
      notifications: { appUpdates: false, overdue: false },
    });
    const stored = await (await getDb()).get('settings', 'app');
    expect(stored?.version).toBe(1);
    expect(stored).not.toHaveProperty('creatorName');
    expect(localStorage.getItem(LEGACY_THEME_STORAGE_KEY)).toBeNull();
    expect(getUserSettingsStats().migrations).toBe(1);
    expect(lastLog()).toMatchObject({ message: 'User settings migrated', decisionIds: ['ADR-0041'] });
  });

  it('migrates a localStorage-only theme (no stored row yet)', async () => {
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, 'dark');
    expect((await loadUserSettings()).theme).toBe('dark');
    expect((await (await getDb()).get('settings', 'app'))?.theme).toBe('dark');
  });

  it('an invalid stored record → defaults, counted and logged, never throws', async () => {
    await (await getDb()).put('settings', { key: 'app', version: 1, language: 'xx' });
    const s = await loadUserSettings();
    expect(s.language).toBe('de');
    expect(getUserSettingsStats().storedInvalid).toBe(1);
    expect(lastLog()).toMatchObject({ level: 'warn', decisionIds: ['ADR-0041'] });
  });

  it('unreadable IndexedDB → defaults, loadFailures counted, error logged', async () => {
    globalThis.indexedDB = {
      open: () => {
        throw new Error('blocked');
      },
    } as unknown as IDBFactory;
    _resetDbForTests();
    const s = await loadUserSettings();
    expect(s.theme).toBe('light');
    expect(getUserSettingsStats().loadFailures).toBe(1);
    expect(lastLog()).toMatchObject({ level: 'error', decisionIds: ['ADR-0041'] });
  });

  it('a reset database does not see the previous database’s settings', async () => {
    await updateUserSettings({ language: 'en' });
    globalThis.indexedDB = new IDBFactory();
    _resetDbForTests();
    expect((await loadUserSettings()).language).toBe('de');
  });
});

describe('update', () => {
  it('notifies subscribers at once and persists', async () => {
    await loadUserSettings();
    const seen: string[] = [];
    const unsubscribe = subscribeUserSettings(() => seen.push(getUserSettings().theme));
    const r = await updateUserSettings({ theme: 'dark' });
    unsubscribe();
    expect(r).toMatchObject({ ok: true, persisted: true });
    expect(seen).toContain('dark');
    expect((await (await getDb()).get('settings', 'app'))?.theme).toBe('dark');
    expect(getUserSettingsStats().saves).toBe(1);
  });

  it('refuses an invalid change (malformed creator uuid) and keeps the current settings', async () => {
    const r = await updateUserSettings((s) => ({ ...s, creator: { name: 'J', email: 'j@x', uuid: 'nope' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toEqual(['uuid']);
    expect(getUserSettings().creator.uuid).toBe('');
    expect(getUserSettingsStats().saves).toBe(0);
  });
});

describe('settings file', () => {
  it('import replaces every setting and persists; export writes the same settings back', async () => {
    const r = await importUserSettingsFile(read('user-settings-v1-valid.json'));
    expect(r.ok).toBe(true);
    expect(getUserSettings().creator.name).toBe('Jane Doe');
    expect(getUserSettings().ssp.seedThisSystemComponent).toBe(false);
    expect((await (await getDb()).get('settings', 'app'))?.language).toBe('en');
    expect(getUserSettingsStats().uploads).toBe(1);

    const { text, filename } = exportUserSettingsFile();
    expect(filename).toMatch(/^talos-settings-\d{4}-\d{2}-\d{2}\.json$/);
    const back = parseUserSettingsFile(text);
    expect(back.ok && back.settings).toEqual(getUserSettings());
    expect(getUserSettingsStats().downloads).toBe(1);
  });

  it('an invalid file changes nothing; rejection is counted and logged with the problem codes', async () => {
    await updateUserSettings({ language: 'en' });
    const r = await importUserSettingsFile(read('user-settings-invalid.json'));
    expect(r.ok).toBe(false);
    expect(getUserSettings().language).toBe('en');
    expect(getUserSettingsStats().uploadRejected).toBe(1);
    expect(lastLog()).toMatchObject({ level: 'warn', message: 'Uploaded settings file rejected', decisionIds: ['ADR-0041'] });
    expect((lastLog().context as { problems: string[] }).problems).toContain('uuid@creator.uuid');
  });

  it('an older-version file is migrated on import', async () => {
    const r = await importUserSettingsFile(read('user-settings-v0-legacy.json'));
    expect(r.ok && r.migratedFrom).toBe(0);
    expect(getUserSettings().creator.email).toBe('erika@example.org');
  });
});
