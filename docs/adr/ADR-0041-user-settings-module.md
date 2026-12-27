# ADR-0041: User Settings Module — Typed, Versioned, Validated, Downloadable

- **Status:** Approved — amended by ADR-0081 (section `views`, tabs)
  — amended by ADR-0113 (`views.sidePanel`)
  — amended by ADR-0090 (section `notifications`)
  — amended by ADR-0092 (tab "Automation")
- **Date:** 2026-12-05
- **Deciders:** Product owner (backlog #3b, 2026-12-05), engineering
- **Decided by:** product owner (settings are their own architecture module; typed schema with
  defaults, validation and a version field with migration; stored in the browser; downloadable
  and uploadable as JSON including the creator information; consolidate the existing ad-hoc
  settings; helpful localized errors; never crash; the SSP `this-system` default is a setting,
  default on); engineering (everything else: file format, migration rules, unknown-key policy,
  module boundaries, boot behaviour, observability)
- **Amends:** ADR-0012 (where the language preference lives), ADR-0020 (where the theme lives —
  no longer `localStorage`), ADR-0033 (settings page and storage of the default creator)
- **Relates to:** ADR-0004 (IndexedDB `settings` store), ADR-0019 (creator), ADR-0023 amendment
  (`this-system` component), ADR-0040
- **Decision IDs:** ADR-0041

## Context

Before this ADR TALOS had three per-user preferences, each stored its own way:

| Preference | Where | Read by |
|---|---|---|
| language | IndexedDB `settings` row `app`, field `language` (`settingsRepository.ts`) | `I18nProvider` |
| theme | `localStorage['talos.theme']` (the `theme` field in the IndexedDB row was written as `'light'` but never read) | `useTheme` in `ThemeToggle` |
| default creator | IndexedDB row, flat `creatorName` / `creatorEmail` / `creatorUuid` | Settings page, 4 creation paths, bootstrap |

There was no schema, no version, no validation (a malformed creator uuid was stored and later
produced schema-invalid OSCAL parties), no way to back the settings up or move them to another
browser, and `lastLibrarySync` was declared but never written. "Clear site data" lost everything.
The product owner asked for settings as a module of their own, downloadable/uploadable as JSON,
and for the new SSP `this-system` default to be one of them.

Other "settings-like" values were reviewed and deliberately **not** made user settings:
`HERO_BACKGROUND`, `VIEWER_URL`, library URLs and limits (`src/config.ts`) are build-time
deployment configuration (ADR-0002, ADR-0029); the library page's "show advanced" toggle and
the sidebar collapse are transient view state.

## Decision

### 1. One module, three layers
| Layer | File | Responsibility |
|---|---|---|
| Model (pure) | `src/models/userSettings.ts` | `UserSettings` type, `defaultUserSettings`, `validateUserSettings` (+ migration), `parseUserSettingsFile` / `serializeUserSettingsFile`, structured `SettingsProblem`s |
| Store | `src/data/userSettingsStore.ts` | in-memory current settings + subscribe, load/migrate/persist (IndexedDB `settings` row `app`), `updateUserSettings`, `importUserSettingsFile`, `exportUserSettingsFile`, logs, metrics |
| React | `src/shared/useUserSettings.ts` | `useUserSettings()` / `useUserSettingsState()` via `useSyncExternalStore` |

Nothing else reads or writes the settings: `settingsRepository.ts` is removed; `I18nProvider`,
`useTheme`, the settings page, `useSeedDefaultCreator`, both assistants, the SSP editor and
bootstrap go through the store. Wording of problems: `src/shared/settingsMessages.ts`.

### 2. Schema (version 1)
```ts
interface UserSettings {
  version: 1;
  language: 'de' | 'en';              // default DEFAULT_LANGUAGE ('de')
  theme: 'light' | 'dark';            // default: prefers-color-scheme, read once in JS (ADR-0020)
  creator: { name: string; email: string; uuid: string }; // '' = not set (ADR-0033)
  ssp: { seedThisSystemComponent: boolean };              // default true (PO 2026-12-05)
}
```
Rules: `language`/`theme` from their enums; creator strings ≤ 500 characters, trimmed; a non-empty
`creator.uuid` must match the OSCAL `uuid` datatype (it becomes a party uuid — ADR-0040); no email
format check (unchanged from ADR-0033); `ssp.seedThisSystemComponent` boolean.

### 3. Versioning and migration
`version` is an integer; `USER_SETTINGS_VERSION` (currently 1) is the single source (the harness
reads it). Loading or uploading an older version migrates it step by step and, for a stored row,
persists the result once (logged, counted). **v0** is the pre-ADR-0041 flat row
(`creatorName`/`creatorEmail`/`creatorUuid`, `language`, the unread `theme`, `lastLibrarySync`);
its migration takes the theme from the legacy `localStorage['talos.theme']` (then removes that key)
and drops `lastLibrarySync`. A stored row without `version` is v0; a *file* without `version` is
an error. A version newer than the app supports is refused ("written by a newer TALOS").
Adding a setting = extend the type + defaults + validation, bump the version only when an existing
key changes meaning or shape (then add a `migrateVn` step and an `older` golden fixture).

### 4. Validation policy (never crash)
- Validation returns structured problems, never throws; codes `file-too-large`, `not-json`,
  `not-object`, `wrong-format`, `version-missing|invalid|newer`, `type`, `enum`, `uuid`,
  `too-long`, plus the warning `unknown-key`. Each problem has a dotted path (`creator.uuid`).
- **All or nothing:** any error rejects the whole input; the current settings stay unchanged.
- **Unknown keys** (top level and inside `creator`/`ssp`) are ignored and reported as a warning —
  a file from a newer patch of the same version still loads; they are not stored.
- **Missing keys** take their default (an older or hand-written partial file still loads).
- An invalid or unreadable *stored* record never blocks boot: defaults are used, the stored row is
  left untouched for diagnosis until the next save, a warning/error is logged and counted.
- The UI renders problems as "<field>: <reason>" from `src/locales/{de,en}.json`
  (`settings_field_*`, `settings_problem_*`) — never English text from the data layer.

### 5. File format (download / upload)
```json
{ "format": "talos-user-settings", "version": 1, "exportedAt": "…",
  "language": "de", "theme": "dark",
  "creator": { "name": "…", "email": "…", "uuid": "…" },
  "ssp": { "seedThisSystemComponent": true } }
```
`format` distinguishes a settings file from an OSCAL document or any other JSON; files above
64 KiB are refused before parsing. Filename `talos-settings-YYYY-MM-DD.json`. The file contains
the creator's name, email and uuid (personal data, chosen by the user — the settings page says
so); nothing is sent anywhere (ADR-0002). Upload replaces every setting.

### 6. Live application (no reload)
The store publishes every change to its subscribers before persisting, so the language
(`I18nProvider`, `<html lang>`), the theme (`useApplyTheme` in the app shell, `data-theme`), the
topbar controls, the settings page and the creation paths all follow at once — whether the change
came from the topbar, the settings page or an upload. `main.tsx` waits up to 1.5 s for the stored
settings before the first render (first paint in the right theme/language); after that it renders
with defaults and the stored settings apply live once read. A change made before the load finished
is applied on top of the loaded settings (`updateUserSettings` awaits the load), never reverted.
Creation paths read the settings at creation time (`loadUserSettings()`), never retroactively
(ADR-0033 §4 unchanged). If persisting fails, the change still applies for the session and the
user is told it will be lost on reload (toast) — download is the way to keep it.

### 7. Observability
Logs with `decision_ids: ["ADR-0041"]`: stored record invalid (problem codes), IndexedDB
unreadable, migration (from → to), unknown stored keys, refused change, upload rejected (problem
codes `code@path`, no values), upload applied, export. `getUserSettingsStats()`: loads,
loadFailures, storedInvalid, migrations, saves, saveFailures, uploads, uploadRejected, downloads —
low-cardinality counters, no personal data in logs or metrics.

## Alternatives considered
- **Keep the theme in `localStorage` (synchronous, no flash).** Two storages for one concept, not
  in the download. Rejected; the boot wait (§6) avoids the flash in practice.
- **A settings context provider instead of a module store.** Needs a provider in every isolated
  component test and cannot be used from non-React code (bootstrap). Rejected for an external store
  read through `useSyncExternalStore`.
- **Reject unknown keys.** Would make every additive future setting a breaking file change.
  Rejected; ignored with a warning.
- **Merge an upload into the current settings.** "Restore from backup" is the use case; a merge
  would make the result depend on browser state. Rejected; replace all (missing keys → defaults).
- **JSON Schema + Ajv for the settings file.** Ajv needs build-time compilation under the CSP
  (ADR-0040) for five fields; hand-written validation gives better, localized messages. Rejected.

## Consequences
**Positive:** one typed, documented source for every user preference; backups and browser moves
are one file; malformed creator uuids can no longer enter OSCAL documents through the settings;
problems are explained in the user's language; adding a setting has a clear recipe.
**Negative:** an extra IndexedDB read before first render (bounded at 1.5 s); a theme change now
goes through IndexedDB (async, imperceptible); the legacy `localStorage` theme key is read once
for migration and then removed.
**Neutral:** no `DB_VERSION` bump — the existing `settings` store and row key are reused.

## Tests
TEST-USET-01 (schema, golden files), TEST-USET-02 (store: load/migrate/persist/import/export,
logs, metrics), TEST-USET-03 (app: live changes, download → clear → upload, localized errors), TEST-USET-04 (E2E
in a real browser),
TEST-SETTINGS-01/02 (creator seeding, settings page), TEST-I18N-01, TEST-THISSYS-01; harness
golden kind `talos-settings` (`tests/data/settings/`).

## Amendment 2026-12-21 (ADR-0060)
The settings gain the section `assessment.currentForMonths` (whole months 1–120, default 12;
problem code `range`); files without it load with the default, so the version stays 1. See ADR-0060.

## Amendment 2026-12-21 (ADR-0066)
New section `expert.showOscalDetails` (default off). Files without it load with the default; the version stays 1.

## Amendment 2026-12-22 (ADR-0072)
New section `documents.versioning` (`timestamp`, `autosemver` or `manual`; default `timestamp`). Files without it load with the default; the version stays 1.

## Amendment 2026-12-23 (ADR-0081)
New section `views.homepage` (`auto`, `path` or `state`; default `auto`). Files without it load with the default; the version stays 1. The page has two tabs, General and Views.
