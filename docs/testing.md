# TALOS Testing Strategy

Decision IDs: ADR-0001 (TDD), plus per-feature ADRs.

## Principles
- **Documentation-first TDD**: ADR + feature-registry entry before code; tests before/with code;
  code is done only when linked tests pass `[ADR-0001]`.
- Every ADR with runtime behavior has ≥1 linked test. Supervisor decisions are ADRs and tested.
- New scenario mid-implementation → stop, add test + golden data, then implement.

## Test types & tools
| Type | Tool | Scope |
|---|---|---|
| Unit / component | Vitest + React Testing Library (jsdom) | codecs, validators, renderer, search, editors, stores |
| Golden round-trip | Vitest + fixtures | `import(json) → model → export(json)` deep-equal per artifact type |
| Contract / schema | Vitest + the build-time generated validators over the vendored NIST v1.2.3 schemas (ADR-0040) | golden fixtures (valid, and invalid with golden `.expected.json` reports, TEST-SCHEMA-02); valid-by-construction contract for every factory/editor/assistant/bootstrap path (TEST-SCHEMA-06) |
| Integration | Vitest (fake-indexeddb) | persistence repositories, library loader, file I/O |
| E2E | Playwright | one major user flow per feature (see E2E convention below) |
| YAML harness | `tests/test_harness/runner.py` | reads `tests/tests.yaml`; **contract & traceability gate** (ADR-0018) — not a JS-runner wrapper; JSON logs + JUnit XML |

## E2E (Playwright) convention — required for every major feature

Every major, user-facing feature **must** ship at least one Playwright E2E test covering its
primary end-to-end flow. A feature slice is not "done" without it.

- **Location & name:** `tests/e2e/<feature>.spec.ts` (`.spec.ts`, not `.test.ts`, so Vitest
  ignores it — Vitest `exclude` covers `tests/e2e/**`).
- **Run:** `npm run test:e2e`. The Playwright `webServer` starts the Vite dev server at
  `http://localhost:5173/talos/`; base path stays `/talos/` (ADR-0002). Never start a server by
  hand in a test.
- **Browser:** `npx playwright install chromium` once; a cloud container that provides `$PLAYWRIGHT_BROWSERS_PATH/chromium`
  needs no install, `playwright.config.ts` uses that one.
- **Selectors:** target stable `data-testid` attributes (e.g. `compdef-list`, `compdef-item`,
  `compdef-upload-input`, `compdef-detail`) or ARIA roles/names — **never** brittle CSS/text-only
  selectors. Each feature adds the `data-testid`s its E2E needs.
- **Isolation:** clear IndexedDB between tests (`afterEach` → `indexedDB.deleteDatabase('talos')`),
  since persistence survives navigations (ADR-0004). Do not rely on test ordering.
- **Scope:** cover the happy path a user actually performs (e.g. upload → list → detail →
  download), plus navigation from the landing page. Exhaustive edge cases stay in Vitest.
- **CI:** `test:e2e` is a **blocking** job in `.github/workflows/ci.yml` (ADR-0048)
  (`playwright install --with-deps chromium` → `npm run test:e2e`) before build/deploy.
- **Reference implementation:** `tests/e2e/componentDefinitions.spec.ts` — copy its shape for
  new features.

## Declarative catalog & harness (`tests/tests.yaml` + `runner.py`) — ADR-0018

`tests/tests.yaml` is the **single source of truth** mapping every test to its feature
(`feature_registry.yaml`) and its ADRs. Each suite is `status: implemented` (has a `file`
that must exist and carry a `Covers TEST-…` header) or `status: planned` (feature still
Draft, no file yet), so the catalog doubles as a test-side status board.

`tests/test_harness/runner.py` is an **independent contract & traceability gate** — it does
*not* run the JS tests (Vitest/Playwright do). It enforces: catalog-structure, file-exists,
traceability (`Covers TEST-*` headers ↔ catalog), feature-linkage, adr-coverage (every ADR in
`adr_coverage_required` keeps ≥1 implemented test), and golden-data (fixtures parse + correct
wrapper/base-fields/`oscal-version` == `OSCAL_AUTHORING_VERSION`, read from
`src/models/oscalBase.ts` — currently 1.2.3; fixtures that test older-version import, e.g.
`component-definition-v1_1.json`, are deliberately not registered as golden documents), plus
`schema-snapshot` (vendored NIST schemas match their recorded sha256/`$id`, ADR-0040). A golden
fixture with `schema_verdict: invalid` (under `tests/data/schema/invalid/`) skips the base-field
assertions but must ship its `<name>.expected.json` compliance report. Golden **user-settings**
files (`kind: talos-settings`, `tests/data/settings/`, ADR-0041) must carry
`"format": "talos-user-settings"`; `verdict: valid` requires the current `USER_SETTINGS_VERSION`
(read from `src/models/userSettings.ts`), `older` an earlier one (migration), `invalid` a
`<name>.expected.json` with `ok: false` and ≥1 `{code, path}` error. Full NIST JSON-Schema
validation of the fixtures runs in Vitest with the production validators (TEST-SCHEMA-02). It emits `test-results/harness-log.jsonl` + `test-results/harness-junit.xml`, exits
non-zero on failure, and gates CI ahead of the JS suite.

- **Run locally:** `npm run test:harness` (needs `pip install -r tests/test_harness/requirements.txt`).
- **Self-tests:** `python -m unittest discover -s tests/test_harness -p 'test_*.py'`.
- **Adding a test:** add its `Covers TEST-…` header *and* a catalog entry — the harness fails
  the build if a test is uncatalogued or a required ADR loses coverage.

## Golden data & snapshots
- `tests/data/` holds golden OSCAL artifacts; `tests/data/schema/invalid/` holds deliberately
  schema-invalid fixtures, each with the golden compliance report TALOS must produce
  (`<name>.expected.json`). The vendored NIST schemas themselves live in `schemas/oscal/<version>/`
  (build input, sha256 in `MANIFEST.json`).
- Seeded test artifacts that a test *uses as a workflow input* (picked as a profile, source,
  baseline, component-definition) must be OSCAL-compliant (`lastModified`, RFC 4122 v4/v5 uuids,
  required fields) — the compliance gate refuses anything else (ADR-0040).
- Intentional output changes update the golden file **in the same commit**, with rationale.
- BSI-derived fixtures retain CC-BY-SA-4.0 attribution.

## Coverage focus
- OSCAL fidelity (no dropped/mangled fields), XSS in markup `[ADR-0009]`, cycle handling in
  imports `[ADR-0014]`, uuid-collision behavior `[ADR-0004]`, version-warning on import
  `[ADR-0007]`, mandatory-creator validation + export gate `[ADR-0019]`, referential integrity of
  responsible-parties `[ADR-0017]`, i18n key parity `[ADR-0012]`, unresolved-reference preservation,
  schema compliance of everything TALOS writes + the compliance gate at every consumption point
  `[ADR-0040]`.

**No network in unit tests:** `tests/setup.ts` replaces `fetch` with one that fails; mock it where needed.
E2E specs that import BSI files serve or block BSI's rule file (`tests/e2e/bsiRulesHelpers.ts`, ADR-0061).

## CI gate
`.github/workflows/ci.yml` runs lint + typecheck + harness + Vitest + Playwright + build on every pull
request and branch push; `deploy.yml` reuses it, so a failure **blocks** the Pages deploy
`[ADR-0002, ADR-0048]`. Harness and Vitest JUnit reports (and the Playwright report on failure) are
run artifacts. `npm audit --audit-level=high` runs as a report-only job. TEST-CI-01 pins the workflow
contract. The build job also checks the size budget (`npm run check:size`, ADR-0074).

**Complete workflow:** `tests/e2e/complianceWorkflow.spec.ts` runs from the BSI library to the dashboard, each step on the
output of the one before (TEST-WORKFLOW-E2E-01). Extend it when a step is added to the main workflow.

**Runtime smoke (ADR-0049):** `tests/e2e/runtimeSmoke.spec.ts` opens every route, page, editor and
tab and fails on any console error — run it after every dependency upgrade (CI does).

**Tabbed pages (ADR-0047):** content of an artifact page sits on a tab that mounts on first open —
a test clicks `tab-<id>` first or renders the route with `?tab=<id>`.

## Metrics
Track change-failure rate and MTTR (final report, T-506); flaky tests are quarantined with an
issue, not ignored.
