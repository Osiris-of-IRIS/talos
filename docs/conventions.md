# TALOS Conventions

Engineering conventions for TALOS. Decision IDs referenced inline.

## Language & structure
- **TypeScript strict**; React 18 function components + hooks.
- Directory layout: `src/app` (shell/router/landing), `src/features/<feature>`, `src/shared`,
  `src/models`, `src/data`, `src/stores`, `src/locales`, `public`.
- One artifact type = one feature folder; each reuses the shared metadata/back-matter editors
  and its own body editor + codec `[ADR-0003]`.

## Naming
- Files: components `PascalCase.tsx`; modules/utilities `camelCase.ts`; tests `*.test.ts(x)`.
- OSCAL models mirror spec names in `PascalCase` interfaces; JSON keys use OSCAL's kebab-case
  handled only in codecs, not in the app model.
- CSS: BEM-ish page classes; tokens per the three-tier architecture `[ADR-0010]`.

## OSCAL handling
- Never render OSCAL markup by hand — always the shared renderer `[ADR-0009]`.
- For *displaying* markup-line/markup-multiline content (not editing), use `<MarkupView>`
  (`src/shared/MarkupView.tsx`), not `<Markup>` directly — it truncates long content to a
  consistent size and offers a modal expand. `<ControlDisplay>`'s own statement/param
  truncation is the one exception `[ADR-0022, ADR-0016]`.
- Author/export **v1.2.3** — always via `OSCAL_AUTHORING_VERSION` (`src/models/oscalBase.ts`),
  never a literal (TEST-VER-02). Import any 1.x: other 1.2.x silently (info log), 1.0/1.1/other
  minors with a warning; upload and library adopt both go through `applyImportVersionPolicy`
  `[ADR-0007]`.
- Data-layer import warnings/errors are **structured** (`ImportWarning`, `OscalVersionError`:
  code + params); the UI renders them with `src/shared/importMessages.ts` — never toast the
  English `message` `[ADR-0007, ADR-0012]`.
- Preserve unknown-but-allowed fields; keep unresolved refs verbatim `[ADR-0003, ADR-0014]`.
- **Use OSCAL's own field before inventing a prop** `[ADR-0044]`: e.g. a by-component's status is
  the native `implementation-status` (`{state, remarks?}`), never a prop.
- **TALOS props are namespaced** `[ADR-0044]`: a prop TALOS defines gets `ns` =
  `TALOS_NS` (`https://osiris-of-iris.github.io/talos/ns`). Add its name to `TALOS_PROP` in
  `src/models/talosProps.ts` and read/write it only via `getTalosProp` / `withTalosProp` /
  `withoutTalosProp` — never spell the name out elsewhere (TEST-NS-01 fails). Readers are strict:
  a same-named prop without `ns` is someone else's; ignore it and keep it. NIST- and BSI-defined
  props (`asset-id`, `tags`, …) are not TALOS props and keep no `ns`.
- **One notion of valid** `[ADR-0040]`: "compliant" = the export document (`buildExportDocument`)
  validates against the vendored NIST schema of its model. Never write a second validity check;
  use `checkRecordCompliance` / `checkArtifactCompliance` (src/data/complianceCheck.ts) and render
  issues with `src/shared/complianceMessages.ts`. Serialize for download only via
  `serializeArtifact` (it writes `"$schema"` and drops empty arrays).
- **TALOS rules are compliance issues** `[ADR-0040 §1a]`: a TALOS-specific requirement on top of
  the schema (today: SSP import-profile resolves — `error`; creator for every model — `warning`)
  goes into `src/data/talosRules.ts` as a finding (pointer into the export document + code +
  severity + `compliance_reason_<code>` in both locales, saying "TALOS rule" or "warning"). A
  `warning` is listed everywhere but never makes an artifact non-compliant or blocks an input
  (filter with `isBlockingIssue`). Never add a download blocker:
  drafts are always downloadable (`…-draft.json`, content unchanged); the gate blocks the input.
- **Every new workflow input goes through the compliance gate** `[ADR-0040]`: a picker that feeds an
  artifact into a later step uses `useInputGate` (commit-on-pick → `await admit(record)`) or
  `useGatedSelection` (held selection → `usable` gates the action), shows `markerFor(uuid)` on the
  options and renders `notice`. Add the consumption point to ADR-0040 §6 and TEST-SCHEMA-08.
- **Valid by construction** `[ADR-0040]`: blank factories, assistants and generators never write an
  empty required array or omit a required field they can fill (seed it, or let the compliance check
  name what only a human can supply). Model types mark OSCAL-required fields as required.
- Never relax the CSP for validation: validators are generated at build time (`tools/oscalValidators.mjs`).
- All entity pickers use the shared entity-search `[ADR-0013]`.
- **Controls are matched by id only** `[ADR-0055]`: never move a reference to another control id, by
  label or otherwise. Ask `requirementStateResolver` whether an SSP requirement still applies, create it
  once per SSP, and show `removed`/`withdrawn` with the `is-not-required` class plus
  `<RequirementStateBadge>`; never disable its fields.
- **One entry per document** `[ADR-0043]`: every path that stores an *incoming* OSCAL document
  (upload, library adopt, a future zip/bulk upload) goes through `importWithIdentity`
  (`src/data/identityImport.ts`) with a resolver from `useIdentityResolver` (list pages: use
  `useArtifactUpload`); never `ArtifactRepository.create` directly. Every path that *creates* an
  artifact starts from a blank factory (`src/features/*/blank.ts`), which writes the TALOS
  document-id. Never compare documents by title; use `sameDocument` / `matchIdentity`
  (`src/models/artifactIdentity.ts`), always within one artifact type.

## UI
- Colors/tokens per `[ADR-0010]`; symbols per `[ADR-0011]` (interactive symbols need
  `aria-label` + `title`). Theme via `data-theme`, never `@media (prefers-color-scheme)`.
- All user-facing strings via `t('key')` `[ADR-0012]`; no hard-coded copy. Default language `de`.
- **Artifact pages are tabbed** `[ADR-0047]`: a read page is `<ArtifactPage>`, an editor wraps its
  sections in `<ArtifactTabs>` (Metadata first, Back-Matter last, list tabs carry a count, empty tabs
  show `<EmptyTab>`). Tab ids are lower-case and stable — they are URLs (`?tab=<id>`); never reuse a
  TALOS prop name as an id (the TEST-NS-01 guard rejects e.g. `'groups'`).
  Add a key to **both** `src/locales/en.json` and `src/locales/de.json` (parity is enforced by
  `TEST-I18N-01`). Isolated component tests render without an `<I18nProvider>` on purpose — the
  `useI18n()` context default resolves against English, so keep the English catalog value
  identical to what a test asserts if the test predates translation.
  Default seed values written into new artifacts (e.g. a blank component's title, the seeded
  `Creator` role title) are **not** translated — they're user-editable document content, not UI
  chrome.
- Resolve a control shown for an SSP or a control-implementation with `resolveControlScoped`
  (through its import profile / `source` first), so profile tailoring shows `[ADR-0050]`.
- On read pages and requirement rows pass `full` to `<ControlDisplay>` (whole statement, ADR-0051);
  lists and pickers stay compact. Pass value layers (by-component first) rather than merging values
  yourself.
- Show a control as `<ControlDisplay>` (full) or `<ControlRef>` (inline): never print a
  `control-id` as raw text — new BSI ids are `_{uuid}`; the label is the readable name
  `[ADR-0016 §6]`. Show a group as `<GroupHeading>`. Anywhere else (messages, aria text) name a control
  or group with `getReadableId` (`src/models/readableId.ts`): label, else id; never read `label` yourself. A source test (TEST-CTRL-04) enforces it.

## User settings `[ADR-0041]`
- Every per-user preference is a field of `UserSettings` (`src/models/userSettings.ts`) — never a
  new `localStorage` key, IndexedDB field or component-local persisted state. Build-time deployment
  values stay in `src/config.ts`.
- Read in React with `useUserSettings()` / `useUserSettingsState()`; read at creation time with
  `await loadUserSettings()`; change with `updateUserSettings(patch | fn)` (validated; returns
  problems). Never write the `settings` store directly.
- Adding a setting: extend the type, `defaultUserSettings`, `validateUserSettings` (problems with a
  dotted path), `settings_field_<path>` labels in both locales, the settings page, the ADR-0041
  schema table and `docs/technical_design.md` §11a; bump `USER_SETTINGS_VERSION` only when an
  existing key changes meaning/shape — then add a `migrateVn` step and an `older` golden file in
  `tests/data/settings/`.
- Settings problems are structured (`code`, `path`, `params`) and rendered with
  `src/shared/settingsMessages.ts`; logs carry codes/paths, never values.

## State & data
- Views read/write via Zustand stores; stores persist through repositories; **never** touch
  IndexedDB from a component `[ADR-0004]`.
- Draft-friendly editing: validation is non-blocking; enforced at export.

## Logging & errors
- Use the logging util (`src/shared/logger.ts`'s `logger`, `createLogger(version)` factory);
  every record includes `decisionIds` + app version. Warnings **yellow**, errors
  **red** in console (toasts still T-035) `[ADR-0002]`.
- Fail fast on invalid config at startup with a clear red error — `validateConfig()` in
  `src/config.ts`, wired in `main.tsx` (T-025).
- Anything fetched from the BSI upstream goes through `fetchUpstream` (`src/data/upstreamFetch.ts`);
  every such promise chain ends in a `.catch` that shows a toast formatted by
  `src/shared/upstreamMessages.ts` — never a bare `.then` `[ADR-0039]`.

## Git & commits
- Dedicated `talos` repo. Conventional-commit style (`feat:`, `fix:`, `docs:`, `test:`).
- Tests + lint + typecheck must pass locally before push (CI re-checks and gates deploy).
- Reference ticket IDs (`T-###`) and ADR IDs in commit bodies where relevant.

## Testing
- TDD: test (+ golden data) before/with code `[ADR-0001]`. New scenario → add test first.
- Golden OSCAL fixtures in `tests/data/`; BSI-derived fixtures carry CC-BY-SA attribution.
- **Every major feature ships a Playwright E2E** in `tests/e2e/<feature>.spec.ts` driving its
  primary flow, using stable `data-testid`/ARIA selectors and clearing IndexedDB per test. See
  the E2E convention in `docs/testing.md` and the reference `tests/e2e/componentDefinitions.spec.ts`.
  UI components must expose `data-testid` hooks for their key elements.
