# TALOS Performance

Decision IDs: ADR-0002, ADR-0074.

## Budgets
| Metric | Budget |
|---|---|
| App shell: JS of the first load incl. one language (gzip) `[ADR-0074]` | ≤ 250 KB, checked in CI |
| Each image `[ADR-0074]` | ≤ 400 KB, checked in CI |
| Time-to-interactive (landing, mid-tier device) | ≤ 2.5 s |
| Open + render a large catalog / component-definition | ≤ 500 ms after fetch |
| IndexedDB list query (typical workspace) | ≤ 50 ms |
| Entity-search keystroke → results | ≤ 100 ms (debounced 200 ms) |

## Techniques
- **Route-level code splitting:** every page but the landing page is a lazy chunk `[ADR-0074]`.
- **Long lists:** class `skip-offscreen` on the content of a row; the browser skips it while it is out of sight, but finds it `[ADR-0097 §12]`.
- **Memoized markup rendering**; optional cache for repeated markup fields `[ADR-0009]`.
- **Incremental search index** rebuilt on store writes; avoid full re-index per keystroke
  `[ADR-0013]`.
- **Lazy library bodies:** fetch catalog/component JSON on open, cache by path+sha `[ADR-0005]`.
- Prefer the dependency-free markup renderer to keep the bundle small `[ADR-0009]`.

## First load (ADR-0074, v0.30.0, 2026-12-22)
- App shell 242.8 → **135.2 KB** gzip: entry 112 KB (React DOM about 63 KB) + texts of one language (de 23.6, en 21.1 KB).
- Landing image 7,040 → **344 KB** (the simple one 5,447 → 203 KB).
- Shell sizes in the older sections below include both languages and most pages.

## Release 0.73.0 (ADR-0116 §8, §9, 2026-12-27)
- No new load: finding a control or document by a looser name is one pass over the list, only if the exact name fails.

## Release 0.72.0 (ADR-0116, 2026-12-27)
- App shell 208.3 KB gzip (texts); the chat is a lazy chunk of 2 KB and shares the operations with the settings. The overview of the panel does not load it.
- Answers are drawn for each piece that arrives; reading a stream is linear. Entries per call went from 200 to 20, as each question sends the whole conversation again.
- Measured with Qwen3 1.7B on 4 processors without a graphics card: 36 s for a question with one look-up, 115 s for the second one. The companion waits as long as the model needs.

## Release 0.71.0 (ADR-0037 §3a, 2026-12-27)
- Members of a group: one read and one write for each SSP that changes; rows out of sight are skipped (`skip-offscreen`).

## Release 0.69.0 (ADR-0115, 2026-12-27)
- Script of the dashboard 460 → 30 KB (129 → 9 KB gzip), as Recharts is gone. App shell 206.7 KB. With the example and BSI's catalog a tab shows about one second after a reload.

## Release 0.68.0 (ADR-0114, 2026-12-27)
- App shell 206.1 KB; the pages of the risk register are lazy chunks. Threats proposed for a process: 0.27 s with BSI's catalog and the example (97 assets); 100 systems with 100 controls each stay below 1 s (TEST-REG-03).
- Tested limits: 1,000 risks in one POA&M are read in less than 1 s (TEST-REG-02).

## Release 0.67.0 (ADR-0112, ADR-0113, 2026-12-26)
- Panel: links between all documents once per change, O(references × documents of the types they may name); 300 SSPs on one profile in less than a second (TEST-PANEL-01). App shell 202.1 KB gzip.

## Release 0.66.0 (ADR-0111, 2026-12-26)
- Links in the back-matter: O(entries × documents), read when the tab opens; 300 × 300 in less than a second (TEST-BACKMATTER-01). App shell 198.1 KB gzip.

## Release 0.65.0 (ADR-0110, 2026-12-26)
- Passing the need on: O(processes × assets reached); 200 processes and 1,000 assets in less than 0.5 s (TEST-NEED-02). App shell: see `npm run check:size`.

## Release 0.62.0 (ADR-0106, ADR-0107, 2026-12-25)
- Assets: 25 rows are drawn, not all; search and filters O(assets × words). SSP groups: O(groups + memberships), only open groups are drawn. App shell 190.8 KB gzip.

## Release 0.61.0 (ADR-0105, 2026-12-25)
- Looking for local models: four requests at once, each given up after 3 s.

## Release 0.60.0 (ADR-0104, 2026-12-25)
- `get_assessment_plan`: O(controls + results of the plan); 20 controls per answer, as an answer may have 1 MB.

## Release 0.59.0 (ADR-0103, 2026-12-25)
- `riskCases`: O(items + log entries); classifying and approving 1,000 actions takes less than a second (TEST-RISK-01).

## Release 0.58.0 (ADR-0102, 2026-12-25)
- Filling an SSP: O(components × their requirements), worked out again when the draft changes. The app shell: see `npm run check:size`.

## Release 0.57.0 (ADR-0101, 2026-12-25)
- What 1,000 controls in three audits ask for: < 1 s (TEST-ACT-02), O(findings + items + requirements).

## Release 0.56.0 (ADR-0099, ADR-0100, 2026-12-25)
- Excel (ADR-0109): 99 SSPs with 8,489 controls: counting 54 ms, saving 0.6 s (1.0 MB), reading and comparing 1.2 s; 300 changes of one SSP accepted in 0.2 s. Linear in rows.
- One more SSP for information, uuids for information types (ADR-0108, v0.63.0): a whole run in the browser 1.1 s for 99 SSPs and 21 profiles, linear in assets and controls.
- Grundschutz++ (1,014 controls), 97 assets: finding the parameters 2 ms, writing 98 SSPs and 20 profiles 146 ms; the page "Responsibilities": loading 139 ms,
  duties 30 ms, practices 19 ms, gaps 22 ms (Node with fake IndexedDB, one run). App shell: see `npm run check:size`.

## Release 0.54.0 (ADR-0016 §4, 2026-12-24)
- Tooltips built on demand, 1,000 controls in the tab "Controls", production build, Chromium: 41,278 → **8,280** elements, opens in about 100 → **48 ms**,
  "Reset filters" 105 → **49 ms** (medians of 7, two rounds; a smaller catalog and another machine than below, so compare within a line only).
- Excluded prerequisites of 1,000 controls < 0.2 s (TEST-PREREQ-01).

## Release 0.53.0 (ADR-0097 §10–§12, ADR-0035 §4a, 2026-12-24)
- Lists of 1,014 controls, **production build**, Chromium: checklist opens in 212 → **165 ms**, "Reset filters" 136 → **90 ms**, the tab "Controls" of
  the catalog 212 → **160 ms**. The figures of 0.52.0 below are of the dev build, which needs about three times as long.
- Prerequisites of 1,000 controls in one chain < 0.2 s, threats of 100 SSPs × 1,000 controls < 1 s (TEST-PREREQ-01, TEST-DASH-01).

## Release 0.52.0 (ADR-0097, 2026-12-24)
- Checklist with the 1,014 controls of Grundschutz++ (dev build, Chromium): a key press in the search 373 → **150 ms**, one tick 285 → **198 ms**, as
  only changed rows are drawn again. A filter about 0.15 s, "Select all shown" for 784 controls 0.4 s, back to the whole list 0.7 s.
- Names of the threats load only when their list is opened. Reading and filtering 1,000 controls < 0.1 s (TEST-ATTR-01).

## Release 0.51.0 (ADR-0092 §17, 2026-12-24)
- Requirement and preview of a proposal load only when they are opened; the list itself is as fast as before.

## Release 0.50.0 (ADR-0095, ADR-0096, 2026-12-24)
- App shell 159.9 → **179.9 KB** gzip: about 17 KB for the data router, the rest for the leave dialog, the focus and new texts.
- Unsaved input is compared only when somebody leaves a page, not while typing.

## Release 0.49.0 (2026-12-24)
- No new dependency. Names of the ring are compared only where they would look the same; at most 24 of them.

## Release 0.48.0 (ADR-0092, 2026-12-23)
- The tab "Automation" is a lazy chunk of its own, so the settings open as fast as before.

## Release 0.47.0 (ADR-0093, ADR-0094, 2026-12-23)
- The search in the sidebar loads the texts of the FAQ with the first search and keeps them. The browser is asked to keep the data after the
  first render; the workspace is only counted for it.

## Release 0.46.0 (ADR-0093, 2026-12-23)
- Page and texts of the FAQ are lazy chunks, one per language. The search runs over all texts at each key: some 25 questions, far below a
  frame.

## Release 0.45.0 (ADR-0092, 2026-12-23)
- The automation page is a lazy chunk; the shell only has the sign in the top bar and the store. All results of one call are written at
  once. Limits: 1 MB per call, 500 results, 1,000 open proposals.

## Release 0.44.0 (ADR-0090, ADR-0091, 2026-12-23)
- Architecture page and the watch for news are lazy chunks. Tree and dependents of 5,000 assets < 0.4 s (TEST-ARCH-01); the lines are
  measured once per layout, linear in assets and connections.

## Release 0.42.0 (ADR-0085–0087, 2026-12-23)
- **App shell** 152.9 → **153.0 KB** gzip. SSP groups of a run: one SHA-1 per group and one transaction; linear in the SSPs.

## OSCAL explanations (ADR-0084, v0.41.0, 2026-12-23)
- **App shell** 150.7 → **152.9 KB** gzip: 48 texts of one language and what shows them.

## Homepage (ADR-0081, v0.38.0, 2026-12-23)
- **App shell** 137.9 → **145.2 KB** gzip. Ring, next step, last documents, zip and library documents are lazy chunks.
- **Production build with Grundschutz++ and both mappings:** page after 0.2 s, ring after 1.0 s; with 500 SSPs 0.3 and 1.1 s,
  longest task 83 ms.
- **Loading the example** (BSI's files served locally): state after 0.7 s, all four library documents after 2.0 s; storing and checking
  the catalog holds up the page once for about 0.8 s.

## SSP page (ADR-0078, v0.35.0, 2026-12-22)
- **State panel** in the development build: figures about 0.85 s after a reload with 500 SSPs, 0.84 s with 6; the tabs do not wait for them.

## Document lists (ADR-0077, v0.34.0, 2026-12-22)
- **500 SSPs** in the development build: rows after about 2.0 s, bars after 2.6 s (v0.33.0: 1.5 s, without state). The first version
  took far longer: every loading step drew all rows, each with a date formatter of its own. Rows are memoized now (TEST-LIST-02);
  a list page must pass the same `row` function as long as nothing changes.
- **Known limit:** many copies of the *same* document are slow to compare (O(n²), ADR-0043): 500 SSPs, 83 of each, take about 4 s.
- **Bundle (gzip):** the shared list chunk has 2.8 KB; app shell 136.5 → 136.7 KB.

## Dashboard ring (ADR-0076, v0.33.0, 2026-12-22)
- **Compute:** O(SSPs × top-level groups) on top of the existing tiles, memoized; 500 SSPs with 50 groups < 100 ms (TEST-DASH-08).
- **Bundle (gzip):** dashboard chunk 127.7 → 132.7 KB; app shell 136.0 → 136.5 KB (texts).
- **PNG export:** 3,840 px wide in about 0.3 to 1.2 s, about 0.6 MB.

## Starchart (ADR-0075, v0.31.0, 2026-12-22)
- **Bundle (gzip):** a lazy page chunk of 14 KB; app shell unchanged but for its texts.
- **Grundschutz++ with both BSI mappings** (all 1,935 stars, 1,804 lines, 1360 × 845 px, *without* a GPU): main thread per frame
  while zooming: median < 1 ms, 95 % < 28 ms; the first version took 139 ms, mostly shrinking large star images.
- **PNG export:** 3,840 px wide in about 0.4 to 1.3 s, 5 to 6 MB for the same documents.
- **Budget:** layout of 4,000 stars < 100 ms (TEST-STAR-02). Layout is O(stars + clusters²), finding a star is one pass over
  the stars, highlighting depends only on that star's relationships.

## OSCAL schema validation (ADR-0040)
- **Bundle impact** (production build, 2026-11-19, gzip): app shell `index-*.js` **143.7 KB**
  (was 243.5 KB on `main` @ 70c1213; the compliance module + 129 new locale keys per language add
  ~14 KB, and the Management Dashboard — Recharts — is now a lazy route chunk, 113.5 KB, so the shell
  is well inside the 250 KB budget). Lazy validator chunks, loaded on the first check of that model:
  catalog 12.9 KB, component-definition 12.8 KB, profile 16.6 KB, SSP 19.9 KB, shared formats 2.2 KB
  (minified 159–270 KB each; documentation keywords stripped before generation).
- **Cost:** schema validation itself is fast (GS++ resolved catalog, ~7 MB: ~20 ms in Node); the
  dominant cost is building the export document (kebab-case conversion + empty-array pruning) of a
  large catalog. TEST-SCHEMA-02 asserts a 1000-control catalog checks in < 1.5 s (incl. export
  document) under the test runner.
- **Strategy — never per keystroke:** stored records are memoized per `type|uuid|updatedAt`
  (bounded, 500 entries) so a list page, a picker and a detail page share one check per saved
  revision; editor drafts are memoized per object identity and debounced 600 ms
  (`DRAFT_COMPLIANCE_DEBOUNCE_MS`); pickers validate their candidates once on mount, sequentially.
  `getComplianceStats().totalMs` and the per-check `durationMs` log field show the real cost.
- **TALOS rules (ADR-0040 §1a, 2026-12-05):** creator + SSP import-profile run on the export
  document in model form (one extra key conversion per *composed* check, memoized like the schema
  result). An SSP check reads the workspace profiles once (`getAll('profiles')`) to resolve its
  import-profile; the profiles' `uuid@updatedAt` list is part of the cache key, so the schema
  validation itself is still done once per saved SSP revision. A list of N SSPs costs N profile
  reads (each O(#profiles), typically a few) — negligible next to schema validation.
- **Bundle after backlog #3b (2026-12-05, gzip):** app shell `index-*.js` **150.9 KB** (+7.2 KB:
  user-settings module, TALOS rules, ~100 new locale keys per language); validator chunks unchanged.
- **If it becomes a problem:** move the check to a Web Worker (CSP `default-src 'self'` allows
  same-origin workers) — a follow-up, not needed at today's sizes.

## Example asset workspace (ADR-0042)
- Production build 2026-12-05 (gzip): the Community Institute Auckland example is its own lazy chunk
  `community-institute-asset-workspace-*.js`, **5.2 KB** (31 KB minified; 97 assets since the PO answer of
  2026-12-05), fetched from the app's origin only
  when "Load example environment" is clicked. App shell `index-*.js` 143.7 → **145.6 KB** (+1.8 KB:
  button, dialog, merge logic, 12 locale keys per language).
- Merge is O(n + m) with id maps (97 assets: a few ms incl. IndexedDB in the test runner;
  `durationMs` in the load log record shows the real cost).

## Example documents (ADR-0063, 2026-12-21)
- **Bundle (gzip):** the 21 documents are a lazy chunk of **47.3 KB**, fetched only by the button; app shell
  **223.8 KB** (budget 250 KB).
- **Cost:** component-source lookups are O(components × stored component-definitions) per render, a few
  dozen at most.

## Mapping collections (ADR-0071, 2026-12-22)
- **Bundle (gzip):** app shell **243.3 KB** (budget 250 KB, v0.28.0); pages 3.3 KB and validator 12.6 KB are lazy chunks.
- **BSI's IT-Grundschutz mapping** (1,185 rows, development build): opens in 0.56 s, a search takes 0.1 s.
- **Related controls and coverage (ADR-0073, v0.29.0):** app shell **244.7 KB** (only texts; the code is in lazy chunks).
  Coverage of that mapping: 30 ms to calculate, 0.7 s to open the tab. The catalog page builds the workspace index only
  if there is a mapping.

## References everywhere, assessment editing (ADR-0067, ADR-0068, 2026-12-22)
- **Bundle (gzip):** app shell 229.2 → **234.6 KB** (budget 250 KB); the shared assessment fields, tasks and terms
  are in the lazy plan chunk (4.1 KB).
- **Compliance checks** read the documents a type may reference once per workspace change, not once per row (they
  stay in memory until the next change).
- **Plan table with 1,000 controls** (development build): 61 ms per keystroke (v0.22: about 200 ms); only the edited
  row is drawn again. The table opens in about 0.9 s.

## References, library page, expert option (ADR-0064–0066, 2026-12-21)
- **Bundle (gzip):** app shell 223.8 → **229.2 KB** (budget 250 KB); the library remarks are a lazy chunk of
  **9.6 KB**, loaded by the library page only.
- **Cost:** searching is linear in entries × words over ~35 KB of text per keystroke, not debounced. PageRank
  runs when the index is generated. Open references: one read of each target type per read page.

## BSI taxonomy (ADR-0070, 2026-12-22)
- One file of about 30 KB when a mapped catalog's Groups tab opens, once per session; matching is linear in
  groups × mapped groups (21 × 20). The bundled copies are lazy chunks.

## BSI rules on import (ADR-0061, 2026-12-21)
- **Bundle (gzip):** app shell 216.5 → **217.6 KB**; interpreter (6.3 KB) and bundled rules (3.2 KB) are
  lazy chunks, loaded with the first check.
- **Cost:** Grundschutz++ (6 MB) 0.55 s in Node, on the main thread after the import; others < 0.2 s.
  TEST-BSIRULES-01 asserts 5,000 findings in < 2 s. The list renders 50 cards at a time.

## Measurement
- **Artifact pages (ADR-0047, 2026-12-13):** a tab panel is rendered only once opened, then kept
  mounted; group trees, Modify rows and new-group control pickers are collapsed, so opening a
  ≈1,000-control catalog or profile renders only the header and the Metadata tab. The profile editor
  resolves its effective control set on every render — O(#controls of its sources), a few ms for
  Grundschutz++ — and every tailoring helper clones the profile once per edit (same as the editors'
  existing `structuredClone`). Bundle: app shell **174.9 KB gzip** (+11.5 KB vs. `main` @ 70978a8:
  tabs, catalog page, Groups/Modify, ~80 locale keys per language) — inside the 250 KB budget.
- **Toolchain upgrade (ADR-0049, 2026-12-13):** Vite 8 (Rolldown) builds in ≈ 0.8 s instead of
  5.7 s; app shell **168.8 KB gzip** (−6.1 KB vs. 0.2.0).
- **Profile modify at resolution (ADR-0050):** one `structuredClone` per tailored control plus one
  param-id index per resolution — linear in the selection; an unmodified profile returns its
  selection untouched (no copy). The profile editor still resolves on every render (see above).
  App shell 171.1 KB gzip (+2.3 KB vs. 0.2.1).
- **React 19 batch (ADR-0049 amendment, 2026-12-13):** app shell **193.9 KB gzip** (+22.8 KB vs.
  0.3.0, mostly React DOM 19) — inside the 250 KB budget, 56 KB headroom left.
- **Full statements (ADR-0051):** statement HTML is built once per control and memoised per
  (control, value layers, language); catalog rows stay collapsed in the Groups tab, and the Controls
  tab renders only the filtered rows. Checked with the real Grundschutz++ catalog (1,001 controls).
- **SSP compliance context (ADR-0051 §7):** SSP compliance checks also read the workspace
  catalogs (one IndexedDB `getAll`) and resolve the import profile once per check — a few ms for
  Grundschutz++ — still debounced and cached by catalog/profile revisions.
- `npm run build && npm run check:size` (CI: the build job) fails if a size budget is exceeded.
- Lighthouse (Playwright) run for TTI on the landing route.
- Micro-benchmarks for codec round-trip and IndexedDB queries on representative BSI fixtures.

## Observability
Structured logs include timing for library fetch, validation, and export; slow operations warn
(yellow) `[ADR-0002]`.

## Assessment plans (ADR-0057, 2026-12-20)
- **Bundle (gzip):** app shell 209.3 KB (v0.11.0) → **213.8 KB** (+4.5 KB: ~75 locale keys per
  language, the objectives module used by the bootstrap, the bundled action-word types). The four
  plan pages are lazy route chunks (1.1–2.8 KB each); the assessment-plan validator is its own lazy
  chunk (18.5 KB), like the other models.
- **Generation:** one baseline resolution per SSP (`requirementStateResolver`), then linear in its
  requirements; the assistant's preview reruns it per SSP when the scope or a filter changes. A
  "control source" filter on a profile resolves that profile's imports once per SSP.
- **Bootstrap:** baseline profiles carry two generated parts per control without own objectives
  (≈2,000 parts for Grundschutz++); resolution applies them like any alter (ADR-0050).

## Dashboard Assessment State (ADR-0060, 2026-12-21)
- **Compute:** one pass over the results' findings (latest per SSP and control), one over the SSPs'
  requirements, one over the POA&Ms; memoized on the stores and the setting.
- **Bundle (gzip):** app shell 216.5 → **217.9 KB** (+1.4 KB: the settings field and ~35 locale keys
  per language); the tile is part of the lazy dashboard chunk.

## POA&M (ADR-0059, 2026-12-21)
- **Order:** Kahn's algorithm over the items' required links, priority by effort; O(n log n + edges)
  per render of the table (n = items of one POA&M, typically tens).
- **Bundle (gzip):** app shell 215.1 → **216.5 KB** (+1.4 KB, mostly ~40 locale keys per language); the three POA&M pages are lazy route chunks (1.2–2.0 KB), the POA&M validator its own lazy chunk (23.6 KB).

## Assessment results (ADR-0058, 2026-12-20)
- **Bundle (gzip):** app shell 213.8 → **215.1 KB** (+1.3 KB: ~35 locale keys per language, the shared
  run filter). The three result pages are lazy route chunks (1.4–1.8 KB); the assessment-results
  validator is its own lazy chunk (28.5 KB).
- **Editing:** every recorded outcome clones the document once (`withResultRow`), linear in its
  observations and findings; counts (`resultSummary`) are one pass over the rows.

## Artifact identity (ADR-0043, 2026-12-06)
- **Bundle (production build, gzip):** app shell `index-*.js` 153.2 KB (`main` @ f342d40) →
  **158.0 KB** (+4.8 KB: identity rules, import path, dialog, badge, 23 locale keys per language and
  the bootstrap loading state); minified it now crosses Vite's 500 kB advisory (514 kB) — the gzip
  budget (250 KB) is what counts.
- **Import/adopt:** one `getAll()` of the incoming type's store (already done by every list load)
  plus O(n · k) identity comparisons (n records of that type, k document-ids each); no hashing of
  document content (version = metadata, ADR-0043 §2), so a 5 MB catalog costs no extra pass.
- **List badge:** `groupByIdentity` is O(n²) pairwise per items change, memoized per list; workspaces
  hold tens of artifacts per type (100 records ≈ 5 000 cheap comparisons).
