/**
 * User-settings store (ADR-0041): the only module that reads or writes the user settings. Keeps the
 * validated current `UserSettings` in memory (subscribable, so every consumer — i18n, theme, the
 * settings page, creation paths — sees a change at once, without a reload), persists it to the
 * single row of the IndexedDB `settings` store, migrates older stored versions (and the legacy
 * localStorage theme) on load, and imports/exports the settings file.
 *
 * Never throws to the UI: an unreadable or invalid stored record falls back to defaults (logged +
 * counted); an invalid upload is rejected with structured problems and changes nothing.
 * Every outcome is logged with decision_ids and counted (`getUserSettingsStats`, low-cardinality).
 *
 * Decision IDs: ADR-0041, ADR-0004, ADR-0012, ADR-0020, ADR-0033.
 */
import { DEFAULT_LANGUAGE } from '@/config';
import { logger } from '@/shared/logger';
import {
  defaultUserSettings,
  parseUserSettingsFile,
  serializeUserSettingsFile,
  userSettingsFilename,
  validateUserSettings,
  type SettingsDefaultsEnv,
  type SettingsProblem,
  type SettingsValidation,
  type UserSettings,
} from '@/models/userSettings';
import { getDb, getDbGeneration, type StoredSettingsRecord } from './db';

export const SETTINGS_DECISION_IDS = ['ADR-0041'];
/** Where ADR-0020 kept the theme before ADR-0041; read once for migration, then removed. */
export const LEGACY_THEME_STORAGE_KEY = 'talos.theme';
const ROW_KEY = 'app';

export interface UserSettingsStats {
  loads: number;
  /** IndexedDB could not be read — defaults used. */
  loadFailures: number;
  /** A stored record failed validation — defaults used. */
  storedInvalid: number;
  /** An older stored version (or the legacy localStorage theme) was migrated. */
  migrations: number;
  saves: number;
  saveFailures: number;
  uploads: number;
  /** Uploaded files rejected by validation. */
  uploadRejected: number;
  downloads: number;
}

const ZERO: UserSettingsStats = {
  loads: 0,
  loadFailures: 0,
  storedInvalid: 0,
  migrations: 0,
  saves: 0,
  saveFailures: 0,
  uploads: 0,
  uploadRejected: 0,
  downloads: 0,
};
let stats: UserSettingsStats = { ...ZERO };

export function getUserSettingsStats(): UserSettingsStats {
  return { ...stats };
}

function env(): SettingsDefaultsEnv {
  let prefersDark: boolean;
  try {
    prefersDark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    prefersDark = false;
  }
  return { defaultLanguage: DEFAULT_LANGUAGE, prefersDark };
}

function readLegacyTheme(): string | null {
  try {
    return globalThis.localStorage?.getItem(LEGACY_THEME_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function removeLegacyTheme(): void {
  try {
    globalThis.localStorage?.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
    // storage unavailable (private mode) — nothing to clean up
  }
}

export interface UserSettingsSnapshot {
  settings: UserSettings;
  /** false until the stored settings were read (defaults are shown meanwhile). */
  loaded: boolean;
}

let snapshot: UserSettingsSnapshot = { settings: defaultUserSettings(env()), loaded: false };
let loadedGeneration = -1;
let loading: { generation: number; promise: Promise<UserSettings> } | null = null;
const listeners = new Set<() => void>();

function publish(settings: UserSettings, loaded: boolean): void {
  snapshot = { settings, loaded };
  for (const l of listeners) l();
}

/** Current settings (defaults until loaded). Synchronous; for React use `useUserSettings`. */
export function getUserSettings(): UserSettings {
  return snapshot.settings;
}

export function getUserSettingsSnapshot(): UserSettingsSnapshot {
  return snapshot;
}

export function subscribeUserSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function persist(settings: UserSettings): Promise<void> {
  const db = await getDb();
  const record: StoredSettingsRecord = { key: ROW_KEY, ...settings };
  await db.put('settings', record);
}

async function readStored(): Promise<UserSettings> {
  const defaults = defaultUserSettings(env());
  let row: StoredSettingsRecord | undefined;
  try {
    const db = await getDb();
    row = await db.get('settings', ROW_KEY);
  } catch (e) {
    stats.loadFailures++;
    logger.error('User settings could not be read — using defaults', SETTINGS_DECISION_IDS, {
      error: e instanceof Error ? e.message : String(e),
    });
    return defaults;
  }

  const legacyTheme = readLegacyTheme();
  if (!row) {
    // First visit — or a pre-ADR-0041 user who only ever toggled the theme (kept in localStorage).
    if (legacyTheme !== 'light' && legacyTheme !== 'dark') return defaults;
    const migrated: UserSettings = { ...defaults, theme: legacyTheme };
    await persistMigration(migrated, 'legacy-theme');
    return migrated;
  }

  const result = validateUserSettings(row, { source: 'stored', env: env(), legacy: { theme: legacyTheme } });
  if (!result.ok) {
    stats.storedInvalid++;
    // The stored row is left untouched (diagnosable) until the next save overwrites it.
    logger.warn('Stored user settings are invalid — using defaults', SETTINGS_DECISION_IDS, {
      problems: result.errors.map((e) => `${e.code}@${e.path}`),
    });
    return defaults;
  }
  if (result.warnings.length > 0) {
    logger.info('Stored user settings contain unknown keys (ignored)', SETTINGS_DECISION_IDS, {
      keys: result.warnings.map((w) => w.path),
    });
  }
  if (result.migratedFrom !== undefined) await persistMigration(result.settings, `v${result.migratedFrom}`);
  return result.settings;
}

async function persistMigration(settings: UserSettings, from: string): Promise<void> {
  stats.migrations++;
  try {
    await persist(settings);
    removeLegacyTheme();
    logger.info('User settings migrated', SETTINGS_DECISION_IDS, { from, to: `v${settings.version}` });
  } catch (e) {
    stats.saveFailures++;
    logger.error('Migrated user settings could not be saved', SETTINGS_DECISION_IDS, {
      from,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

/**
 * Read (once per database) and publish the stored settings. Safe to call any number of times;
 * concurrent calls share one read. Resolves with defaults on any failure — never rejects.
 */
export function loadUserSettings(): Promise<UserSettings> {
  const generation = getDbGeneration();
  if (loadedGeneration === generation) return Promise.resolve(snapshot.settings);
  if (loading && loading.generation === generation) return loading.promise;
  // Settings of an earlier database (tests reset it) must not leak into this one while it loads.
  if (loadedGeneration !== -1) {
    loadedGeneration = -1;
    snapshot = { settings: defaultUserSettings(env()), loaded: false };
  }
  stats.loads++;
  const promise = readStored().then((settings) => {
    // A newer database (tests reset it) or load superseded this one: keep the newer state.
    if (getDbGeneration() !== generation) return snapshot.settings;
    loadedGeneration = generation;
    publish(settings, true);
    return settings;
  });
  loading = { generation, promise };
  return promise;
}

export type SettingsChange = Partial<Omit<UserSettings, 'version'>> | ((current: UserSettings) => UserSettings);

export type SettingsUpdateResult =
  | { ok: true; settings: UserSettings; persisted: boolean }
  | { ok: false; errors: SettingsProblem[] };

/**
 * Validate and apply a change. The in-memory settings (and every subscriber) update first, so the
 * UI reacts at once; then the change is persisted. An invalid change is refused and changes nothing.
 */
export async function updateUserSettings(change: SettingsChange): Promise<SettingsUpdateResult> {
  await loadUserSettings();
  const current = snapshot.settings;
  const candidate = typeof change === 'function' ? change(current) : { ...current, ...change };
  const result = validateUserSettings(candidate, { source: 'stored', env: env() });
  if (!result.ok) {
    logger.warn('User settings change refused (invalid)', SETTINGS_DECISION_IDS, {
      problems: result.errors.map((e) => `${e.code}@${e.path}`),
    });
    return { ok: false, errors: result.errors };
  }
  publish(result.settings, true);
  return { ok: true, settings: result.settings, persisted: await save(result.settings) };
}

async function save(settings: UserSettings): Promise<boolean> {
  try {
    await persist(settings);
    stats.saves++;
    return true;
  } catch (e) {
    stats.saveFailures++;
    logger.error('User settings could not be saved', SETTINGS_DECISION_IDS, {
      error: e instanceof Error ? e.message : String(e),
    });
    return false;
  }
}

/**
 * Replace every setting with the content of an uploaded settings file — all or nothing. On any
 * problem the current settings stay as they are and the problems are returned for display.
 */
export async function importUserSettingsFile(
  text: string,
): Promise<SettingsValidation & { persisted?: boolean }> {
  await loadUserSettings();
  const result = parseUserSettingsFile(text, env());
  if (!result.ok) {
    stats.uploadRejected++;
    logger.warn('Uploaded settings file rejected', SETTINGS_DECISION_IDS, {
      problems: result.errors.map((e) => `${e.code}@${e.path}`),
    });
    return result;
  }
  publish(result.settings, true);
  stats.uploads++;
  logger.info('Settings file imported', SETTINGS_DECISION_IDS, {
    unknownKeys: result.warnings.length,
    ...(result.migratedFrom !== undefined ? { migratedFrom: `v${result.migratedFrom}` } : {}),
  });
  return { ...result, persisted: await save(result.settings) };
}

/** The current settings as a downloadable file (text + suggested filename). */
export function exportUserSettingsFile(): { text: string; filename: string } {
  stats.downloads++;
  logger.info('Settings file exported', SETTINGS_DECISION_IDS);
  return { text: serializeUserSettingsFile(snapshot.settings), filename: userSettingsFilename() };
}

/** Test hook: forget the in-memory state and the counters. */
export function _resetUserSettingsForTests(): void {
  stats = { ...ZERO };
  loadedGeneration = -1;
  loading = null;
  snapshot = { settings: defaultUserSettings(env()), loaded: false };
  for (const l of listeners) l();
}
