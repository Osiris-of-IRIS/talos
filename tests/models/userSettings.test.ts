/**
 * User-settings schema (ADR-0041): defaults, validation with structured problems, unknown keys,
 * version handling + v0 migration, file parse/serialize round-trip — against the golden fixtures in
 * tests/data/settings/.
 * Decision IDs: ADR-0001, ADR-0041, ADR-0033, ADR-0012, ADR-0020.
 * Covers TEST-USET-01, TEST-USET-05.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  defaultUserSettings,
  parseUserSettingsFile,
  serializeUserSettingsFile,
  userSettingsFilename,
  validateUserSettings,
  USER_SETTINGS_FORMAT,
  USER_SETTINGS_VERSION,
  MAX_SETTINGS_FILE_BYTES,
  hasDefaultCreator,
} from '@/models/userSettings';

const DIR = resolve(__dirname, '..', 'data', 'settings');
const read = (name: string) => readFileSync(join(DIR, name), 'utf-8');

describe('defaults', () => {
  it('are version 1, de, light, no creator, this-system seeding ON', () => {
    expect(defaultUserSettings()).toEqual({
      version: 1,
      language: 'de',
      theme: 'light',
      creator: { name: '', email: '', uuid: '' },
      ssp: { seedThisSystemComponent: true },
      assessment: { currentForMonths: 12 },
      expert: { showOscalDetails: false },
      documents: { versioning: 'timestamp' },
      views: { homepage: 'auto', sidePanel: true },
      notifications: { appUpdates: false, overdue: false },
    });
  });

  it('take the first-visit theme from prefers-color-scheme and the configured default language', () => {
    const d = defaultUserSettings({ prefersDark: true, defaultLanguage: 'en' });
    expect(d.theme).toBe('dark');
    expect(d.language).toBe('en');
  });
});

describe('golden settings files', () => {
  it('v1 valid file → exactly its settings, no warnings', () => {
    const r = parseUserSettingsFile(read('user-settings-v1-valid.json'));
    expect(r).toEqual({
      ok: true,
      warnings: [],
      settings: {
        version: 1,
        language: 'en',
        theme: 'dark',
        creator: { name: 'Jane Doe', email: 'jane.doe@example.org', uuid: '6b1c5a0e-2f3d-4c8a-9e7b-1a2b3c4d5e6f' },
        ssp: { seedThisSystemComponent: false },
        assessment: { currentForMonths: 6 },
        expert: { showOscalDetails: true },
        documents: { versioning: 'autosemver' },
        views: { homepage: 'path', sidePanel: false },
        notifications: { appUpdates: false, overdue: false },
      },
    });
  });

  it('unknown keys are ignored and reported as warnings (top level and nested)', () => {
    const r = parseUserSettingsFile(read('user-settings-v1-unknown-keys.json'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.map((w) => `${w.code} ${w.path}`)).toEqual([
      'unknown-key fontSize',
      'unknown-key creator.phone',
      'unknown-key ssp.autoSave',
    ]);
    expect(r.settings.creator).toEqual({ name: 'Max Mustermann', email: 'max@example.org', uuid: '' });
    expect(r.settings).not.toHaveProperty('fontSize');
  });

  it('older version (v0, the pre-ADR-0041 flat record) is migrated to v1', () => {
    const r = parseUserSettingsFile(read('user-settings-v0-legacy.json'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(0);
    expect(r.warnings).toEqual([]);
    expect(r.settings).toEqual({
      version: 1,
      language: 'en',
      // v0's `theme` was never read (the real one lived in localStorage) → default
      theme: 'light',
      creator: { name: 'Erika Musterfrau', email: 'erika@example.org', uuid: '0f8fad5b-d9cb-469f-a165-70867728950e' },
      ssp: { seedThisSystemComponent: true },
      assessment: { currentForMonths: 12 },
      expert: { showOscalDetails: false },
      documents: { versioning: 'timestamp' },
      views: { homepage: 'auto', sidePanel: true },
      notifications: { appUpdates: false, overdue: false },
    });
  });

  it.each(['user-settings-invalid', 'user-settings-newer-version'])(
    '%s yields exactly its golden errors and no settings',
    (name) => {
      const expected = JSON.parse(read(`${name}.expected.json`)) as { errors: { code: string; path: string }[] };
      const r = parseUserSettingsFile(read(`${name}.json`));
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.errors.map((e) => ({ code: e.code, path: e.path }))).toEqual(expected.errors);
    },
  );

  it('malformed (truncated) JSON → not-json, never throws', () => {
    const r = parseUserSettingsFile(read('user-settings-malformed.txt'));
    expect(r).toEqual({ ok: false, errors: [{ code: 'not-json', path: '', params: {} }] });
  });
});

describe('validation edge cases', () => {
  it.each([null, 42, 'x', [], true])('a non-object (%j) → not-object', (input) => {
    const r = validateUserSettings(input, { source: 'file' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('not-object');
  });

  it('a file without the format marker (e.g. an OSCAL document) → wrong-format', () => {
    const r = parseUserSettingsFile(JSON.stringify({ catalog: { uuid: 'x' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([{ code: 'wrong-format', path: 'format', params: { expected: USER_SETTINGS_FORMAT } }]);
  });

  it('a file without a version → version-missing; a non-integer version → version-invalid', () => {
    const a = parseUserSettingsFile(JSON.stringify({ format: USER_SETTINGS_FORMAT }));
    const b = parseUserSettingsFile(JSON.stringify({ format: USER_SETTINGS_FORMAT, version: '1' }));
    const c = parseUserSettingsFile(JSON.stringify({ format: USER_SETTINGS_FORMAT, version: 1.5 }));
    expect(!a.ok && a.errors[0]!.code).toBe('version-missing');
    expect(!b.ok && b.errors[0]!.code).toBe('version-invalid');
    expect(!c.ok && c.errors[0]!.code).toBe('version-invalid');
  });

  it('a stored legacy row without format/version is accepted as v0 (localStorage theme carried over)', () => {
    const r = validateUserSettings(
      { key: 'app', language: 'de', theme: 'light', creatorName: 'A', creatorEmail: 'a@x' },
      { source: 'stored', legacy: { theme: 'dark' } },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(0);
    expect(r.settings.theme).toBe('dark');
    expect(r.settings.creator).toEqual({ name: 'A', email: 'a@x', uuid: '' });
  });

  it('missing keys take their defaults; values are trimmed', () => {
    const r = parseUserSettingsFile(
      JSON.stringify({ format: USER_SETTINGS_FORMAT, version: 1, creator: { name: '  Jane  ' } }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.settings.creator).toEqual({ name: 'Jane', email: '', uuid: '' });
      expect(r.settings.ssp.seedThisSystemComponent).toBe(true);
      expect(r.settings.language).toBe('de');
    }
  });

  it('a wrongly typed section and an over-long value are errors, not crashes', () => {
    const r = parseUserSettingsFile(
      JSON.stringify({ format: USER_SETTINGS_FORMAT, version: 1, creator: 'Jane', ssp: [true] }),
    );
    expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual(['type creator', 'type ssp']);
    const long = parseUserSettingsFile(
      JSON.stringify({ format: USER_SETTINGS_FORMAT, version: 1, creator: { name: 'x'.repeat(501) } }),
    );
    expect(!long.ok && long.errors[0]!.code).toBe('too-long');
  });

  it('refuses a file above the size limit before parsing it', () => {
    const r = parseUserSettingsFile(' '.repeat(MAX_SETTINGS_FILE_BYTES + 1));
    expect(!r.ok && r.errors[0]!.code).toBe('file-too-large');
  });
});

describe('assessment currency (ADR-0060, PO Q5 2026-12-20)', () => {
  const withMonths = (value: unknown) =>
    validateUserSettings({ format: 'talos-user-settings', version: 1, assessment: { currentForMonths: value } }, { source: 'file' });

  it('takes any whole number of months from 1 to 120; a file without it gets 12', () => {
    for (const months of [1, 3, 6, 12, 7, 120]) {
      const r = withMonths(months);
      expect(r.ok && r.settings.assessment.currentForMonths).toBe(months);
    }
    const r = validateUserSettings({ format: 'talos-user-settings', version: 1 }, { source: 'file' });
    expect(r.ok && r.settings.assessment).toEqual({ currentForMonths: 12 });
  });

  it('refuses 0, 121, fractions and non-numbers', () => {
    for (const bad of [0, 121, 2.5, '6', -1]) {
      const r = withMonths(bad);
      expect(r.ok, String(bad)).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.path)).toEqual(['assessment.currentForMonths']);
    }
  });
});

describe('file round-trip', () => {
  it('serialize → parse gives the same settings; the file carries format + version first', () => {
    const settings = {
      ...defaultUserSettings(),
      theme: 'dark' as const,
      creator: { name: 'Jane', email: 'j@x.org', uuid: '6b1c5a0e-2f3d-4c8a-9e7b-1a2b3c4d5e6f' },
    };
    const text = serializeUserSettingsFile(settings, '2026-12-05T00:00:00.000Z');
    const doc = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(doc).slice(0, 2)).toEqual(['format', 'version']);
    expect(doc.version).toBe(USER_SETTINGS_VERSION);
    const r = parseUserSettingsFile(text);
    expect(r).toEqual({ ok: true, settings, warnings: [] });
  });

  it('filename is talos-settings-<date>.json', () => {
    expect(userSettingsFilename(new Date('2026-12-05T13:00:00Z'))).toBe('talos-settings-2026-12-05.json');
  });

  it('hasDefaultCreator needs both name and email', () => {
    expect(hasDefaultCreator({ name: 'a', email: '', uuid: '' })).toBe(false);
    expect(hasDefaultCreator({ name: 'a', email: 'b', uuid: '' })).toBe(true);
  });
});

describe('OSCAL expert option (ADR-0066)', () => {
  const load = (expert: unknown) =>
    validateUserSettings({ format: 'talos-user-settings', version: 1, expert }, { source: 'file' });
  it('is off when a file does not name it, and keeps what a file says', () => {
    for (const [expert, on] of [[undefined, false], [{}, false], [{ showOscalDetails: true }, true]] as const) {
      const r = load(expert);
      expect(r.ok && r.settings.expert.showOscalDetails).toBe(on);
    }
  });
  it('rejects wrong types and names the setting; reports unknown keys', () => {
    for (const [expert, path] of [[{ showOscalDetails: 'yes' }, 'expert.showOscalDetails'], ['on', 'expert']] as const) {
      const r = load(expert);
      expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual([`type ${path}`]);
    }
    const r = load({ showOscalDetails: true, other: 1 });
    expect(r.ok && r.warnings.map((w) => w.path)).toEqual(['expert.other']);
  });
});

describe('version strategy of new documents (ADR-0072)', () => {
  const load = (documents: unknown) =>
    validateUserSettings({ format: 'talos-user-settings', version: 1, documents }, { source: 'file' });
  it('is timestamp when a file does not name it, and keeps what a file says', () => {
    for (const [documents, expected] of [[undefined, 'timestamp'], [{}, 'timestamp'], [{ versioning: 'manual' }, 'manual']] as const) {
      const r = load(documents);
      expect(r.ok && r.settings.documents.versioning).toBe(expected);
    }
  });
  it('rejects other values and names the setting; reports unknown keys', () => {
    for (const [documents, problem] of [[{ versioning: 'semver' }, 'enum documents.versioning'], ['x', 'type documents']] as const) {
      const r = load(documents);
      expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual([problem]);
    }
    const r = load({ versioning: 'manual', other: 1 });
    expect(r.ok && r.warnings.map((w) => w.path)).toEqual(['documents.other']);
  });
});

describe('what the homepage shows (ADR-0081)', () => {
  const load = (views: unknown) => validateUserSettings({ format: 'talos-user-settings', version: 1, views }, { source: 'file' });
  it.each([[undefined, 'auto'], [{}, 'auto'], [{ homepage: 'state' }, 'state']] as const)('%o → %s', (views, expected) => {
    const r = load(views);
    expect(r.ok && r.settings.views.homepage).toBe(expected);
  });
  it.each([[{ homepage: 'circle' }, 'enum views.homepage'], ['x', 'type views']] as const)('%o is refused', (views, problem) => {
    const r = load(views);
    expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual([problem]);
  });
});

describe('the panel beside the page (ADR-0113)', () => {
  const load = (views: unknown) => validateUserSettings({ format: 'talos-user-settings', version: 1, views }, { source: 'file' });
  it.each([[{}, true], [{ sidePanel: false }, false]] as const)('%o → %s', (views, expected) => {
    const r = load(views);
    expect(r.ok && r.settings.views.sidePanel).toBe(expected);
  });
  it('only yes or no', () => {
    const r = load({ sidePanel: 'open' });
    expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual(['type views.sidePanel']);
  });
});

describe('notifications (ADR-0090)', () => {
  const load = (notifications: unknown) => validateUserSettings({ format: 'talos-user-settings', version: 1, notifications }, { source: 'file' });
  it('are off unless the file says otherwise', () => {
    for (const [given, expected] of [[undefined, [false, false]], [{}, [false, false]], [{ overdue: true }, [false, true]]] as const) {
      const r = load(given);
      expect(r.ok && [r.settings.notifications.appUpdates, r.settings.notifications.overdue]).toEqual(expected);
    }
  });
  it.each([['on', 'type notifications'], [{ overdue: 'yes' }, 'type notifications.overdue']] as const)('%o is refused', (given, problem) => {
    const r = load(given);
    expect(!r.ok && r.errors.map((e) => `${e.code} ${e.path}`)).toEqual([problem]);
  });
});
