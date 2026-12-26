/**
 * User settings (ADR-0041): the one typed schema for every per-user preference TALOS keeps —
 * language (ADR-0012), theme (ADR-0020), the default creator identity (ADR-0033, ADR-0019) and the
 * SSP `this-system` default component (ADR-0023 amendment) and how many months an assessment counts as
 * current (ADR-0060), the OSCAL expert option (ADR-0066) the version strategy (ADR-0072), what the homepage shows (ADR-0081), the panel beside the page (ADR-0113) and browser notifications (ADR-0090). Pure: defaults, migration of older
 * versions, validation with structured problems (localized by src/shared/settingsMessages.ts) and
 * the downloadable/uploadable JSON file format. Persistence, caching, logging and metrics live in
 * src/data/userSettingsStore.ts.
 *
 * Validation never throws: anything that is not a plain object, has a wrong type, an unsupported
 * version or a malformed value yields problems; unknown keys are dropped with a warning (a file
 * from a newer patch of the same version still loads); missing keys take their default.
 *
 * Decision IDs: ADR-0041, ADR-0012, ADR-0020, ADR-0033, ADR-0019.
 */

import { VERSION_STRATEGIES, type VersionStrategy } from './documentVersion';

export type SettingsLanguage = 'de' | 'en';
export type SettingsTheme = 'light' | 'dark';

export const SETTINGS_LANGUAGES: readonly SettingsLanguage[] = ['de', 'en'];
export const SETTINGS_THEMES: readonly SettingsTheme[] = ['light', 'dark'];

/** Current schema version. Bump it, add a `migrate` step and an older-version golden fixture. */
export const USER_SETTINGS_VERSION = 1;
/** Marker every settings file carries, so an OSCAL document or another JSON file is not mistaken for one. */
export const USER_SETTINGS_FORMAT = 'talos-user-settings';
/** Uploaded settings files larger than this are refused before parsing (a real file is < 1 KiB). */
export const MAX_SETTINGS_FILE_BYTES = 64 * 1024;
/** Longest accepted creator name / email (defensive bound for uploaded files). */
export const MAX_SETTINGS_TEXT_LENGTH = 500;

/** Default creator identity (ADR-0033). Empty string = not set. */
export interface CreatorSettings {
  name: string;
  email: string;
  /** Stable OSCAL party uuid reused in every new document; '' until first saved. */
  uuid: string;
}

export interface SspSettings {
  /** Seed a `this-system` component into every new SSP (PO decision 2026-12-05; default on). */
  seedThisSystemComponent: boolean;
}

/** Assessment layer (ADR-0060, PO Q5 2026-12-20). */
export interface AssessmentSettings {
  /** A control's latest finding counts as current for this many months (whole, 1–120; default 12). */
  currentForMonths: number;
}

export const ASSESSMENT_MONTHS_PRESETS = [1, 3, 6, 12] as const;
export const ASSESSMENT_MONTHS_MIN = 1;
export const ASSESSMENT_MONTHS_MAX = 120;

/** For users who know OSCAL (ADR-0066). */
export interface ExpertSettings {
  /** Show compliance badges and BSI rule findings (default off; "not compliant" always shows). */
  showOscalDetails: boolean;
}

/** New documents (ADR-0072). */
export interface DocumentSettings {
  /** How the version of a new document is managed (default timestamp, PO 2026-12-22). */
  versioning: VersionStrategy;
}

/** What the homepage shows first (ADR-0081): `auto` = the workflow until there is an SSP, then the state. */
export const HOMEPAGE_VIEWS = ['auto', 'path', 'state'] as const;
export type HomepageView = (typeof HOMEPAGE_VIEWS)[number];
export interface ViewSettings {
  homepage: HomepageView;
  /** The panel beside the page on a large screen (ADR-0113). */
  sidePanel: boolean;
}

/** Browser notifications (ADR-0090), off until the user agrees. */
export interface NotificationSettings {
  appUpdates: boolean;
  /** POA&M items past their deadline. */
  overdue: boolean;
}

export interface UserSettings {
  version: typeof USER_SETTINGS_VERSION;
  language: SettingsLanguage;
  theme: SettingsTheme;
  creator: CreatorSettings;
  ssp: SspSettings;
  assessment: AssessmentSettings;
  expert: ExpertSettings;
  documents: DocumentSettings;
  views: ViewSettings;
  notifications: NotificationSettings;
}

export interface SettingsDefaultsEnv {
  /** Initial default language (src/config.ts DEFAULT_LANGUAGE). */
  defaultLanguage?: SettingsLanguage;
  /** `prefers-color-scheme: dark`, read once in JS for the first-visit theme only (ADR-0020). */
  prefersDark?: boolean;
}

export function defaultUserSettings(env: SettingsDefaultsEnv = {}): UserSettings {
  return {
    version: USER_SETTINGS_VERSION,
    language: env.defaultLanguage ?? 'de',
    theme: env.prefersDark ? 'dark' : 'light',
    creator: { name: '', email: '', uuid: '' },
    ssp: { seedThisSystemComponent: true },
    assessment: { currentForMonths: 12 },
    expert: { showOscalDetails: false },
    documents: { versioning: 'timestamp' },
    views: { homepage: 'auto', sidePanel: true },
    notifications: { appUpdates: false, overdue: false },
  };
}

export type SettingsProblemCode =
  | 'file-too-large'
  | 'not-json'
  | 'not-object'
  | 'wrong-format'
  | 'version-missing'
  | 'version-invalid'
  | 'version-newer'
  | 'type'
  | 'enum'
  | 'uuid'
  | 'too-long'
  | 'range'
  | 'unknown-key';

/** One validation problem; `path` is a dotted key path (`creator.uuid`), '' for the whole file. */
export interface SettingsProblem {
  code: SettingsProblemCode;
  path: string;
  params: Record<string, string>;
}

export type SettingsValidation =
  | {
      ok: true;
      settings: UserSettings;
      /** Non-fatal: unknown keys that were ignored. */
      warnings: SettingsProblem[];
      /** The version the input declared when it was older than the current one. */
      migratedFrom?: number;
    }
  | { ok: false; errors: SettingsProblem[] };

/** OSCAL `uuid` datatype (RFC 4122 version 4 or 5) — the creator uuid becomes a party uuid. */
export const OSCAL_UUID_PATTERN =
  /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[45][0-9A-Fa-f]{3}-[89ABab][0-9A-Fa-f]{3}-[0-9A-Fa-f]{12}$/;

type Json = Record<string, unknown>;

function isPlainObject(v: unknown): v is Json {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function problem(code: SettingsProblemCode, path: string, params: Record<string, string> = {}): SettingsProblem {
  return { code, path, params };
}

/**
 * v0 = the record TALOS stored before ADR-0041 (single `settings` row, flat fields:
 * `language`, `theme` — never actually read, the real theme lived in localStorage `talos.theme` —
 * `creatorName`, `creatorEmail`, `creatorUuid`, `lastLibrarySync` — never written). The caller
 * passes the legacy localStorage theme, if any, so the user's real theme survives the migration.
 */
function migrateV0(v0: Json, legacy: { theme?: unknown }): Json {
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const out: Json = { version: 1 };
  if ('language' in v0) out.language = v0.language;
  const theme = legacy.theme === 'light' || legacy.theme === 'dark' ? legacy.theme : undefined;
  if (theme) out.theme = theme;
  const creator: Json = {};
  if (str(v0.creatorName) !== undefined) creator.name = v0.creatorName;
  if (str(v0.creatorEmail) !== undefined) creator.email = v0.creatorEmail;
  if (str(v0.creatorUuid) !== undefined) creator.uuid = v0.creatorUuid;
  if (Object.keys(creator).length > 0) out.creator = creator;
  return out;
}

/** v0 keys that the migration knows and consumes — not reported as unknown. */
const V0_KEYS = new Set(['key', 'format', 'version', 'language', 'theme', 'creatorName', 'creatorEmail', 'creatorUuid', 'lastLibrarySync']);

export interface ValidateOptions {
  /** Files must carry `format` and `version`; the stored record may be a legacy v0 row without them. */
  source: 'file' | 'stored';
  env?: SettingsDefaultsEnv;
  /** Legacy pre-ADR-0041 values outside the record (localStorage theme), for the v0 migration. */
  legacy?: { theme?: unknown };
}

function readString(
  obj: Json,
  key: string,
  path: string,
  fallback: string,
  errors: SettingsProblem[],
): string {
  if (!(key in obj) || obj[key] === undefined || obj[key] === null) return fallback;
  const v = obj[key];
  if (typeof v !== 'string') {
    errors.push(problem('type', path, { expected: 'string' }));
    return fallback;
  }
  if (v.length > MAX_SETTINGS_TEXT_LENGTH) {
    errors.push(problem('too-long', path, { max: String(MAX_SETTINGS_TEXT_LENGTH) }));
    return fallback;
  }
  return v.trim();
}

function readEnum<T extends string>(
  obj: Json,
  key: string,
  allowed: readonly T[],
  fallback: T,
  errors: SettingsProblem[],
  path: string = key,
): T {
  if (!(key in obj) || obj[key] === undefined || obj[key] === null) return fallback;
  const v = obj[key];
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    errors.push(problem('enum', path, { allowed: allowed.join(', '), value: String(JSON.stringify(v)).slice(0, 40) }));
    return fallback;
  }
  return v as T;
}

function unknownKeys(obj: Json, known: readonly string[], prefix: string, out: SettingsProblem[]): void {
  for (const k of Object.keys(obj)) {
    if (!known.includes(k)) out.push(problem('unknown-key', prefix ? `${prefix}.${k}` : k));
  }
}

const TOP_KEYS = ['key', 'format', 'version', 'exportedAt', 'language', 'theme', 'creator', 'ssp', 'assessment', 'expert', 'documents', 'views', 'notifications'] as const;
const ASSESSMENT_KEYS = ['currentForMonths'] as const;
const EXPERT_KEYS = ['showOscalDetails'] as const;
const DOCUMENTS_KEYS = ['versioning'] as const;
const VIEWS_KEYS = ['homepage', 'sidePanel'] as const;
const NOTIFICATIONS_KEYS = ['appUpdates', 'overdue'] as const;
const CREATOR_KEYS = ['name', 'email', 'uuid'] as const;
const SSP_KEYS = ['seedThisSystemComponent'] as const;

/**
 * Validate (and migrate) a settings object — an uploaded file's parsed JSON or the stored record.
 * All-or-nothing: any error rejects the whole input; the caller keeps the current settings.
 */
export function validateUserSettings(input: unknown, options: ValidateOptions): SettingsValidation {
  if (!isPlainObject(input)) return { ok: false, errors: [problem('not-object', '')] };
  const errors: SettingsProblem[] = [];
  const warnings: SettingsProblem[] = [];

  if (options.source === 'file' && input.format !== USER_SETTINGS_FORMAT) {
    return { ok: false, errors: [problem('wrong-format', 'format', { expected: USER_SETTINGS_FORMAT })] };
  }

  let version: number;
  if (!('version' in input)) {
    if (options.source === 'file') return { ok: false, errors: [problem('version-missing', 'version')] };
    version = 0; // legacy stored row (pre-ADR-0041)
  } else if (typeof input.version !== 'number' || !Number.isInteger(input.version) || input.version < 0) {
    return { ok: false, errors: [problem('version-invalid', 'version', { value: String(JSON.stringify(input.version)).slice(0, 40) })] };
  } else {
    version = input.version;
  }
  if (version > USER_SETTINGS_VERSION) {
    return {
      ok: false,
      errors: [problem('version-newer', 'version', { version: String(version), supported: String(USER_SETTINGS_VERSION) })],
    };
  }

  let v1: Json = input;
  if (version === 0) {
    unknownKeys(input, [...V0_KEYS], '', warnings);
    v1 = migrateV0(input, options.legacy ?? {});
  } else {
    unknownKeys(input, TOP_KEYS, '', warnings);
  }

  const defaults = defaultUserSettings(options.env);
  const language = readEnum(v1, 'language', SETTINGS_LANGUAGES, defaults.language, errors);
  const theme = readEnum(v1, 'theme', SETTINGS_THEMES, defaults.theme, errors);

  const creator = { ...defaults.creator };
  if ('creator' in v1 && v1.creator !== undefined && v1.creator !== null) {
    if (!isPlainObject(v1.creator)) {
      errors.push(problem('type', 'creator', { expected: 'object' }));
    } else {
      const c = v1.creator;
      unknownKeys(c, CREATOR_KEYS, 'creator', warnings);
      creator.name = readString(c, 'name', 'creator.name', '', errors);
      creator.email = readString(c, 'email', 'creator.email', '', errors);
      creator.uuid = readString(c, 'uuid', 'creator.uuid', '', errors);
      if (creator.uuid && !OSCAL_UUID_PATTERN.test(creator.uuid)) {
        errors.push(problem('uuid', 'creator.uuid', { value: creator.uuid.slice(0, 40) }));
      }
    }
  }

  const ssp = { ...defaults.ssp };
  if ('ssp' in v1 && v1.ssp !== undefined && v1.ssp !== null) {
    if (!isPlainObject(v1.ssp)) {
      errors.push(problem('type', 'ssp', { expected: 'object' }));
    } else {
      unknownKeys(v1.ssp, SSP_KEYS, 'ssp', warnings);
      const seed = v1.ssp.seedThisSystemComponent;
      if (seed !== undefined && seed !== null) {
        if (typeof seed !== 'boolean') errors.push(problem('type', 'ssp.seedThisSystemComponent', { expected: 'boolean' }));
        else ssp.seedThisSystemComponent = seed;
      }
    }
  }

  const assessment = { ...defaults.assessment };
  if ('assessment' in v1 && v1.assessment !== undefined && v1.assessment !== null) {
    if (!isPlainObject(v1.assessment)) {
      errors.push(problem('type', 'assessment', { expected: 'object' }));
    } else {
      unknownKeys(v1.assessment, ASSESSMENT_KEYS, 'assessment', warnings);
      const months = v1.assessment.currentForMonths;
      if (months !== undefined && months !== null) {
        if (typeof months !== 'number' || !Number.isInteger(months) || months < ASSESSMENT_MONTHS_MIN || months > ASSESSMENT_MONTHS_MAX) {
          errors.push(
            problem('range', 'assessment.currentForMonths', {
              value: String(JSON.stringify(months)).slice(0, 40),
              min: String(ASSESSMENT_MONTHS_MIN),
              max: String(ASSESSMENT_MONTHS_MAX),
            }),
          );
        } else assessment.currentForMonths = months;
      }
    }
  }

  const expert = { ...defaults.expert };
  if ('expert' in v1 && v1.expert !== undefined && v1.expert !== null) {
    if (!isPlainObject(v1.expert)) {
      errors.push(problem('type', 'expert', { expected: 'object' }));
    } else {
      unknownKeys(v1.expert, EXPERT_KEYS, 'expert', warnings);
      const show = v1.expert.showOscalDetails;
      if (show !== undefined && show !== null) {
        if (typeof show !== 'boolean') errors.push(problem('type', 'expert.showOscalDetails', { expected: 'boolean' }));
        else expert.showOscalDetails = show;
      }
    }
  }

  const documents = { ...defaults.documents };
  if ('documents' in v1 && v1.documents !== undefined && v1.documents !== null) {
    if (!isPlainObject(v1.documents)) {
      errors.push(problem('type', 'documents', { expected: 'object' }));
    } else {
      unknownKeys(v1.documents, DOCUMENTS_KEYS, 'documents', warnings);
      documents.versioning = readEnum(v1.documents, 'versioning', VERSION_STRATEGIES, documents.versioning, errors, 'documents.versioning');
    }
  }

  const views = { ...defaults.views };
  if ('views' in v1 && v1.views !== undefined && v1.views !== null) {
    if (!isPlainObject(v1.views)) {
      errors.push(problem('type', 'views', { expected: 'object' }));
    } else {
      unknownKeys(v1.views, VIEWS_KEYS, 'views', warnings);
      views.homepage = readEnum(v1.views, 'homepage', HOMEPAGE_VIEWS, views.homepage, errors, 'views.homepage');
      const panel = v1.views.sidePanel;
      if (panel !== undefined && panel !== null) {
        if (typeof panel !== 'boolean') errors.push(problem('type', 'views.sidePanel', { expected: 'boolean' }));
        else views.sidePanel = panel;
      }
    }
  }

  const notifications = { ...defaults.notifications };
  if ('notifications' in v1 && v1.notifications !== undefined && v1.notifications !== null) {
    if (!isPlainObject(v1.notifications)) {
      errors.push(problem('type', 'notifications', { expected: 'object' }));
    } else {
      unknownKeys(v1.notifications, NOTIFICATIONS_KEYS, 'notifications', warnings);
      for (const key of NOTIFICATIONS_KEYS) {
        const on = v1.notifications[key];
        if (on === undefined || on === null) continue;
        if (typeof on !== 'boolean') errors.push(problem('type', `notifications.${key}`, { expected: 'boolean' }));
        else notifications[key] = on;
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  const settings: UserSettings = { version: USER_SETTINGS_VERSION, language, theme, creator, ssp, assessment, expert, documents, views, notifications };
  return version < USER_SETTINGS_VERSION
    ? { ok: true, settings, warnings, migratedFrom: version }
    : { ok: true, settings, warnings };
}

/** Parse and validate the text of an uploaded settings file. Never throws. */
export function parseUserSettingsFile(text: string, env?: SettingsDefaultsEnv): SettingsValidation {
  if (text.length > MAX_SETTINGS_FILE_BYTES) {
    return { ok: false, errors: [problem('file-too-large', '', { max: String(MAX_SETTINGS_FILE_BYTES / 1024) })] };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: [problem('not-json', '')] };
  }
  return validateUserSettings(json, { source: 'file', env });
}

/** The downloadable settings file: format marker, version, then every setting (stable key order). */
export function serializeUserSettingsFile(settings: UserSettings, exportedAt: string = new Date().toISOString()): string {
  const doc = {
    format: USER_SETTINGS_FORMAT,
    version: settings.version,
    exportedAt,
    language: settings.language,
    theme: settings.theme,
    creator: { ...settings.creator },
    ssp: { ...settings.ssp },
    assessment: { ...settings.assessment },
    expert: { ...settings.expert },
    documents: { ...settings.documents },
    views: { ...settings.views },
    notifications: { ...settings.notifications },
  };
  return JSON.stringify(doc, null, 2);
}

/** `talos-settings-YYYY-MM-DD.json` */
export function userSettingsFilename(now: Date = new Date()): string {
  return `talos-settings-${now.toISOString().slice(0, 10)}.json`;
}

/** True when both a creator name and email are set (the bar `applyDefaultCreator` uses, ADR-0033). */
export function hasDefaultCreator(creator: CreatorSettings): boolean {
  return Boolean(creator.name.trim() && creator.email.trim());
}
