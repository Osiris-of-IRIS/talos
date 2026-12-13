# TALOS Performance

Decision IDs: ADR-0002. Verification: todo T-503.

## Budgets (initial targets)
| Metric | Budget |
|---|---|
| App-shell JS (gzip) | ≤ 250 KB |
| Time-to-interactive (landing, mid-tier device) | ≤ 2.5 s |
| Open + render a large catalog / component-definition | ≤ 500 ms after fetch |
| IndexedDB list query (typical workspace) | ≤ 50 ms |
| Entity-search keystroke → results | ≤ 100 ms (debounced 200 ms) |

## Techniques
- **Route-level code splitting** (per feature) so the landing page stays light.
- **Virtualized lists** for large catalogs / long requirement tables.
- **Memoized markup rendering**; optional cache for repeated markup fields `[ADR-0009]`.
- **Incremental search index** rebuilt on store writes; avoid full re-index per keystroke
  `[ADR-0013]`.
- **Lazy library bodies:** fetch catalog/component JSON on open, cache by path+sha `[ADR-0005]`.
- Prefer the dependency-free markup renderer to keep the bundle small `[ADR-0009]`.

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
- Production build 2026-12-05 (gzip): the RecPlast example is its own lazy chunk
  `recplast-asset-workspace-*.js`, **5.2 KB** (31 KB minified; 97 assets since the PO answer of
  2026-12-05), fetched from the app's origin only
  when "Load example environment" is clicked. App shell `index-*.js` 143.7 → **145.6 KB** (+1.8 KB:
  button, dialog, merge logic, 12 locale keys per language).
- Merge is O(n + m) with id maps (97 assets: a few ms incl. IndexedDB in the test runner;
  `durationMs` in the load log record shows the real cost).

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
- Vite bundle-size report in CI; fail the build if the shell budget regresses.
- Lighthouse (Playwright) run for TTI on the landing route.
- Micro-benchmarks for codec round-trip and IndexedDB queries on representative BSI fixtures.

## Observability
Structured logs include timing for library fetch, validation, and export; slow operations warn
(yellow) `[ADR-0002]`.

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
