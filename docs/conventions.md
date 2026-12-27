# TALOS Conventions

Engineering conventions for TALOS. Decision IDs referenced inline.

## Language & structure
- **TypeScript strict**; React 19 function components + hooks.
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
- **Messages** below the pages are codes with params: an `AppMessage`, or a thrown `UserError` (`src/models/appMessage.ts`), with
  `message_<code>` in both language files. Pages show errors with `errorMessage(t, e)`, or `errorDetail(t, e)` inside a text that says what
  failed; never `e.message` `[ADR-0095]`. Versions: `src/shared/importMessages.ts` `[ADR-0007]`.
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
  the schema (today: every import resolves — ADR-0067 §3; creator for every model — `warning`)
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
- **Show OSCAL internals to experts only** `[ADR-0066]`: compliance goes through `<ComplianceBadge>` or
  `<DraftCompliancePanel>`; anything else that only makes sense to someone who knows OSCAL asks
  `useUserSettings().expert.showOscalDetails`. What blocks a user is always shown.
- **Explain OSCAL with `<OscalNote>`** `[ADR-0084]`: a new tab or assistant gets a note in `src/shared/oscalNotes.ts`, a field only
  if its term is not obvious (`<Field oscal>`). OSCAL's own names stand in backticks and must exist in the NIST schemas.
- Never relax the CSP for validation: validators are generated at build time (`tools/oscalValidators.mjs`).
- **A reference to another document resolves through `resolveReference`** `[ADR-0067]`, never by comparing
  ids or titles in a feature. A new kind of reference is added to `referencesOf`
  (`src/data/artifactReferences.ts`): it is then required, listed when open and offered "Resolve…". A test
  that uses a document as an input stores what it references (`tests/data/referencedDocument.ts`).
- **Link to the BSI viewer** only with `viewerHref(libraryPath)`; it gives none for what BSI does not publish `[ADR-0008]`. **Which document a back-matter entry names:** `backMatterTargets` `[ADR-0111]`. **Which document a reference may name** (cycle, compliance): `useReferenceAdmission`.
- **Address of a library document** only with `libraryRawUrl`, its path with `libraryPathOf`; whether it is BSI's: `isBsiLibraryPath` `[ADR-0112]`. **What belongs to a document:** `relatedDocuments` `[ADR-0113]`.
- **The latest finding per control** comes from `latestFindings` (`src/data/latestFindings.ts`), with the documents in the order
  `inOrderMade`; did a control fail its last audit: `failedControls` (`src/data/assessedSsp.ts`). Days: `src/models/day.ts` `[ADR-0060 §3]`.
- **Actions** `[ADR-0101]`: close an item or accept its risk only with `poamDecisions.ts`; ask `itemState`, never the status, whether it is open.
  What an audit changes comes from `actionChanges` (`src/data/poamUpkeep.ts`).
- **Risks of unmet controls** `[ADR-0103]`: ask `riskCases` (`src/data/riskApproval.ts`) where one stands; classify, analyse and approve only through that module.
- **Risk register** `[ADR-0114]`: risks of processes and assets change only through `src/data/riskRegister.ts`; what an analysis says is read and written in `riskAnalysis.ts`, all risks in one list are `riskRows`. The scales of the institution: `methodOf`, found with `riskHome`;
  name a grade with `useGradeTexts`, never with the text key alone. Approvals of a whole content: `src/models/managementApproval.ts`.
- **Results of an assessment** are written only through `withResultRow`; it keeps what a document from elsewhere says beside the row `[ADR-0058 §2a]`. `not-assessed` with `notChecked` says why it could not be checked `[ADR-0104]`.
- **What an SSP has to meet** (required, additional, missing, status) only through `sspRequirements` (`src/data/sspRequirements.ts`)
  `[ADR-0098]`. A new figure asks it; it never counts the requirements of the SSP by itself.
- All entity pickers use the shared entity-search `[ADR-0013]`.
- **Timestamps in documents:** `nowTimestamp()`; **document-id of a new document:** `newDocumentId()`; find a
  document another one references with `findReferenced()` (assessment documents: `findReferencedById()`), never by comparing uuids `[ADR-0062]`.
- **Version and `last-modified`** `[ADR-0072]`: `ArtifactRepository.update` sets both on a save, never the caller; a new
  document gets `applyDocumentDefaults` (creator, strategy) and, right before `create`, `stampNew`.
- Find the component-definition an SSP component came from only with `src/data/componentSource.ts`, and
  add one with `withComponentFromDefinition` (it writes the `imported-from` link) `[ADR-0063]`.
- **Mapped controls** are shown only through `resolveMappings` (`src/data/mappingResolution.ts`): id, `alt-identifier`,
  UUID in any catalog, label `[ADR-0071]`. To decide *which* control is meant, compare `MappedItem.key` with
  `controlKeys(control)`; a key that is not a UUID counts only in the catalog the mapping names `[ADR-0073]`.
- **Controls are matched by id only** `[ADR-0055]`: never move a reference to another control id, by
  label or otherwise. Ask `requirementStateResolver` whether an SSP requirement still applies, create it
  once per SSP, and show `removed`/`withdrawn` with the `is-not-required` class plus
  `<RequirementStateBadge>`; never disable its fields.
- **Offer controls for a new selection through `activeControlEntries`** (`src/models/controlDiff.ts`) `[ADR-0055]`:
  withdrawn ones are left out with their number; never drop one that is already selected.
- **BSI's attributes of a control** (security level, threats, modal verb, effort, protection goals) only through
  `src/models/controlAttributes.ts` `[ADR-0097]`. The filter is
  `<AttributeFilterBar>` (`src/features/shared/controlFilter/`). A list where one picks controls is `<ControlSelectionChecklist>`: it has the filters and never drops a
  selection a filter hides.
- **Links between controls** (`rel=required`, `related`) of a selection or POA&M only through `src/data/prerequisites.ts` `[ADR-0097]`.
- **Who is responsible** `[ADR-0099]`: read and change it only through `src/data/responsiblePlaces.ts`, edit with `<ResponsibleField>`, show with
  `<ResponsibleView>`; a new place in a document is added there. Which parameters name people: `src/models/peopleParams.ts`. People: `src/data/peopleStore.ts`;
  never write somebody into a document who has no task there, and never hand the list to a program `[ADR-0100]`.
- **Protection need** `[ADR-0110]`: processes only through `src/data/processStore.ts`; what follows for assets says `needChanges`, for an SSP `withNeedInSsp`. Whether a word means a high need: `needOf`, `isHighNeed`.
- **Why a target-object category does not apply** `[ADR-0108]`: only through `src/models/categoryDecisions.ts`; what is still open says `checkCategories`. Information never counts as not applicable.
- **BSI scope properties** only through `src/models/scopeProps.ts` `[ADR-0069, ADR-0088]`; which ones a type may have is said there. Whether a catalog
  is a resolved profile: `isResolvedCatalog` (`src/data/resolvedCatalog.ts`). A new OSCAL release goes into `OSCAL_RELEASES`.
- **Assessment objectives and methods** `[ADR-0057]`: read and generate them only through
  `src/models/assessmentObjectives.ts`, edit them only through `src/models/assessmentParts.ts` and show them with
  the fields of `src/features/shared/assessment/AssessmentFields.tsx` `[ADR-0068]`; a generated part carries the `generated-by` TALOS prop and
  ranks below authored ones; a plan's local objective carries `objective-source`.
- **An inventory item keeps its uuid** for the same `asset-id` when an SSP is regenerated (`withKnownInventoryUuids`)
  `[ADR-0053 §3]`; edit what a plan's task looks at only through `src/models/assessmentSubjects.ts` `[ADR-0068]`.
- **Save a changed profile with `saveProfile`** (`src/data/saveProfile.ts`), never with the repository's
  `update`: it records the controls the change drops `[ADR-0055]`.
- **One entry per document** `[ADR-0043]`: every path that stores an *incoming* OSCAL document
  (upload, library adopt, a future zip/bulk upload) goes through `importWithIdentity`
  (`src/data/identityImport.ts`) with a resolver from `useIdentityResolver` (list pages: use
  `useArtifactUpload`); never `ArtifactRepository.create` directly. Every path that *creates* an
  artifact starts from a blank factory (`src/features/*/blank.ts`), which writes the TALOS
  document-id. Never compare documents by title; use `sameDocument` / `matchIdentity`
  (`src/models/artifactIdentity.ts`), always within one artifact type.

## UI
- **A new feature** goes into the step it belongs to in `src/app/navigation.ts`; homepage and sidebar follow `[ADR-0081]`.
  The read page of any document: `documentPath()`; its name: `document_type_<type>`.
- **Canvas colours** come from CSS tokens (`readPalette` in `src/features/starchart/palette.ts`), never from code `[ADR-0075]`.
- **A list of OSCAL documents** is an `<ArtifactListPage>` (`src/features/shared/artifactList/`); the page passes only what is special
  to its type. A share is a `<ProgressBar>`, rounded with `percentOf` `[ADR-0077]`.
- **Table with many columns:** `<StackableTable>`, which fits a phone; `compact` for few short ones, `compact="named"` if the first cell names the row. **SSP of an assessment document:** `src/data/assessedSsp.ts` `[ADR-0079]`.
- **Charts and drawings:** the dashboard is made of `src/features/dashboard/parts.tsx` (card, figure, bar, rows, switch) `[ADR-0115]`: explanations go into `info`, details into a `<Tip>` and into the table, never only into the tip. `src/shared/ring/` for a share of controls,
  `<PngExportMenu>` for "Save as PNG" `[ADR-0034, ADR-0076]`. Figures about risks only from `riskOverview`.
- **A list that can have hundreds of rows:** `skip-offscreen` (`src/shared/skipOffscreen.css`) inside the row `[ADR-0097]`; what shows on hover is built then (`useTooltip`) `[ADR-0016]`.
- **Is this the same control?** Compare `controlIdKeys(control)` with `normalizeControlIdKey(id)`, never the ids as written `[ADR-0021]`.
- **Link to the starchart:** `<StarchartLink>`. **Colour of a BSI practice:** `practiceFocus()` and `--color-practice-*` `[ADR-0080]`.
- **FAQ:** who changes behaviour searches `src/locales/faq.*.json` for it. New questions: `src/features/faq/entries.ts`. `<FaqHint>` only where
  people hesitate or something can go wrong; at most six in the app `[ADR-0093]`.
- **Excel files** `[ADR-0109]`: only through `src/data/xlsxWrite.ts` and `xlsxRead.ts`; what a file wants to change becomes a proposal.
- **Programs** reach documents only through `runOperation`; what it reads comes from `visibleWorkspace`. A new operation goes into
  `operations.json`; one that writes is a proposal, and never deletes `[ADR-0092]`.
- **Asking a model** `[ADR-0116]`: only through `ask` (`src/features/automation/chat/store.ts`). Whatever goes to a provider first calls `requireConfirmed`; a new one gets an entry in `PROVIDERS`, a text `chat_consent_<id>` and its address in the CSP. Never put a key into a store, log or message.
- **Relations of assets** only through `relatedIds` and `withRelation`; what kind of thing an asset is: `kindResolver` `[ADR-0091]`.
- **Implementation status:** shown with `<StatusLabel>`, coloured with `STATUS_LOOK`; a control as a whole has `controlStatus()` `[ADR-0078]`.
- **Icons:** `<Icon name>`, alone on a button `<IconButton icon label>`; never an emoji. Which one, and how to add one from Lucide: `[ADR-0011]`.
- **Form fields:** `<Field label hint>` (`composite` around a `<MarkupEditor>`), files `<FileField>`; a control of our own passes `aria-describedby` on. A hint outside `<Field>` has an
  id, and its control or group names it in `aria-describedby`; `fields` puts them side by side,
  `fields fields--bar` is a row with its button `[ADR-0082]`.
  A page where one types reports it with `useUnsavedChanges(value)` and calls what it returns after saving, before `navigate` `[ADR-0096]`.
  In a form with required fields the others are `optional` and the button's description names what is missing `[ADR-0086]`.
- Colors/tokens per `[ADR-0010]`; status signs and arrows are text `[ADR-0078]`. Theme via `data-theme`, never `@media (prefers-color-scheme)`.
- **Pages are loaded on demand** `[ADR-0074]`: add a route with `page(() => import(…), 'Name')` in `src/app/App.tsx`, never with
  a static import. Images: WebP of at most 400 KB in `src/assets/`, the original in `resources/`.
- All user-facing strings via `t('key')` `[ADR-0012]`; no hard-coded copy. Default language `de`.
- **Terms and repeated texts are written once** `[ADR-0083]`: write `{@control}`, `{@^profiles}` or `"@common_title"` instead of the
  word; TEST-TERMS-01 names the one to use. Tests that need the texts import `tests/resolvedTexts.ts`, not the JSON files.
- **Plain language** `[ADR-0085]`: say who acts ("Sie", "TALOS"), use verbs, at most 20 words in a German sentence, no masculine forms
  (TEST-LANG-01). English follows in spirit.
- **Actions of a whole document** `[ADR-0106]`: a `<HeaderAction>` in `<ArtifactHeader>`; Edit, Download and one main action, all others in `menu`. An editor has
  `<SaveAction>` there. A page of a document has the class `document-page`. Results of a long form: a `<Modal>`. A filter of a list is in the address, and bulk actions never take what it hides.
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
  `[ADR-0016 §6]`. Show a group as `<GroupHeading>`, a parameter as `<ParamRef>` (aria text: `getParamName`). Anywhere else (messages, aria text) name a control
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
  `errorMessage` — never a bare `.then` `[ADR-0039]`.
- New import paths pass the file as received as `document` to `importWithIdentity` and its result to
  `useAnnounceBsiFindings()` `[ADR-0061]`.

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
