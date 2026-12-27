# TALOS Operations

Decision IDs: ADR-0002 (deploy), ADR-0005 (library), ADR-0001 (CI). TALOS is a static site —
"operations" means build/deploy, the library manifest, and client-side observability.

## A new release
The build writes `version.json` from `package.json`; open tabs compare it with their own version (ADR-0090). Raise the version with every
release, or nobody is told.

## A change of the companion
Raise `version` in `tools/companion/release.json` and write the new checksum there; the failing test shows it. Users of the older one are
then told to update (ADR-0092 §16). Try the commands it shows with the real Claude Code: no test runs them.
The chat with a real model or provider is not tested either (ADR-0116): ask one question of each before a release that changes `src/features/automation/chat/`.

## Build & deploy
- **Dedicated `talos` GitHub repo**, GitHub Pages, Vite `base: '/talos/'`.
- GitHub Actions (ADR-0048): `.github/workflows/ci.yml` checks every pull request and branch
  (static, unit, e2e, build jobs + report-only `npm audit`); `.github/workflows/deploy.yml` on `main`
  calls it and then deploys `/dist` via `actions/deploy-pages`.
- **Dependencies (ADR-0049):** Dependabot opens grouped update PRs every Monday (npm minor/patch
  in one PR, majors one by one, GitHub Actions in one PR); merge them once CI is green. The audit
  job reports new advisories between those runs.
- **Runbook — "CI is red":** open the failing job; download `harness-report`, `vitest-junit` or
  `playwright-report` from the run's artifacts. The audit job never fails the run; read its log.
- **Runbook — "the example lacks BSI documents":** the log says which one failed (`ADR-0081`, `ADR-0039`). If BSI moved or renamed
  it, regenerate the library index; if its document-id changed, correct `src/data/examples/community-institute-library-documents.json`.
- **Recommended:** protect `main` (Settings → Branches) and require the CI jobs Static, Unit, E2E and
  Build (owner action, not configured by the workflows).
- `404.html` = copy of `index.html` for non-hash path fallback `[ADR-0002]`.
- URL: `https://<user>.github.io/talos/`. License: **MIT** (code); BSI content CC-BY-SA-4.0.

## BSI library manifest `[ADR-0005, ADR-0039]`
- TALOS follows BSI's **live `main`** (PO Q1). `src/data/library-index.json` is bundled; it lists
  every library path plus the namespace CSV paths, with the upstream commit it was generated from.
- **Runbook — "library adopt / target-object picker / Threats Addressed shows HTTP 404":**
  1. `npm run check:library` — lists every indexed path/namespace URL with its HTTP status
     (`--json` for machine-readable lines with `decision_ids`).
  2. Regenerate: `npm run gen:library-index` (writes `library-index.json` and `library-remarks.json`; GitHub Trees
     API; set `GITHUB_TOKEN` if rate-limited) or `--clone <path-to-clone>` from a fresh clone.
     Read the stderr warnings: unrecognised files in the OSCAL layers are listed, not indexed —
     extend `tools/libraryLayout.mjs` (+ TEST-LIB-04) if BSI introduced a new suffix.
  3. Refresh `tests/data/bsi/target_object_categories.csv` from the same commit and run
     `npm run check` (TEST-TOC-05 flags golden asset mappings that no longer exist upstream).
  4. Re-run `npm run check:library`, commit, deploy.
- **NIST and ISM** `[ADR-0112]`: paths with `nist/` or `ism/` are in `library-others.json`. After a new release or a moved file: correct `tools/otherLibraries.mjs` if needed, then `npm run gen:other-libraries` (behind a proxy with `NODE_USE_ENV_PROXY=1`).
- `library-drift.yml` runs this check every Monday and on demand. A failed run names the missing files in its summary; continue with step 2.
  Never wire it into the deploy gate: CI must not depend on BSI's repository.

## Runtime observability (client-side)
- Structured JSON-shaped logs via a logging util, each with `decision_ids`; in-app ring buffer
  for a diagnostics panel; warnings **yellow**, errors **red** `[ADR-0002]`.
- Config validated at startup; invalid config halts boot with a red error.
- **What to monitor post-deploy:** `BSI upstream resource could not be loaded` error records
  (context: `resource`, `url`, `status`) and `getUpstreamStats()` (`failures`, `notFound`,
  `servedFromCache`, `byResource`) — a rising `notFound` means BSI moved files; run the runbook.
- **OSCAL compliance (ADR-0040):** `getComplianceStats()` (`checks`, `compliant`, `nonCompliant`,
  `unchecked`, `totalMs`, `gateAllowed`, `gateBlocked`, `compliantExports`, `draftExports`) and the
  `ADR-0040` log records ("not compliant" with type + issue count + first pointer + duration;
  "Compliance gate: … refused"; "Exported … as a draft"). A rise in `nonCompliant` for
  *library-adopted* artifacts means BSI published schema-invalid content; a rise in `draftExports`
  means TALOS-authored output is not compliant often enough (an editor gap). A failed validator
  chunk load (offline right after a deploy) is retried on the next check.
- **TALOS rules (ADR-0040 §1a):** `getComplianceStats().talosRuleViolations` /
  `withWarnings` and the `talosIssues` / `warnings` fields of the "not compliant" records.
  `withWarnings` rises with adopted content without a creator (BSI component-definitions carry
  none at upstream `c3f3785`) — informational, it never blocks anything.
- **User settings (ADR-0041):** `getUserSettingsStats()` (`loads`, `loadFailures`,
  `storedInvalid`, `migrations`, `saves`, `saveFailures`, `uploads`, `uploadRejected`,
  `downloads`) and `ADR-0041` log records. `loadFailures`/`saveFailures` > 0 mean IndexedDB is
  unavailable (private mode, quota) — settings then live for the session only and the user is told
  so; `storedInvalid` > 0 after a release means a migration gap (bump the version + add a step);
  `uploadRejected` with `version-newer` means users move files between TALOS versions.
- **Artifact identity (ADR-0043):** `getIdentityImportStats()` (`byOutcome`: `new`,
  `already-loaded`, `updated`, `kept-both`, `conflict`, `cancelled`; `bySource`: `upload`,
  `library`) and `Artifact identity decision` log records (`warn` for conflicts). A high `conflict`
  share means users carry duplicates from before ADR-0043 (they must delete extras); a high
  `cancelled` share suggests the dialog wording is unclear.
- **BSI rules (ADR-0061):** `getBsiRulesStats()` (`checks`, `withFindings`, `bundledUsed`, `failed`,
  `totalMs`). A rising `bundledUsed` means BSI's live rule file moved or changed format: regenerate the
  index, then copy the file to `schemas/bsi/` and update commit, sha256 and `$id` in its `MANIFEST.json`.
- **BSI taxonomy (ADR-0070):** the same for `byResource['bsi-taxonomy']` and `schemas/bsi/taxonomy/`; a mapping for
  another catalog needs the index and a bundled copy.
- **Runbook — "new OSCAL release":** download the release's `oscal_{catalog,profile,component,ssp}_schema.json`
  into `schemas/oscal/<version>/`, write its `MANIFEST.json` (url, sha256, `$id`), bump
  `OSCAL_AUTHORING_VERSION` (ADR-0007), `npm run check` + harness (`schema-snapshot`).

## Failure modes & handling
| Failure | Handling |
|---|---|
| Library/namespace fetch fails / offline | Retry transient errors with backoff; serve cache with yellow warning; else red toast + `error` log `[ADR-0005, ADR-0039]` |
| BSI moved a file upstream (HTTP 404) | No retry; toast names resource + URL and says the index needs an update; follow the runbook above `[ADR-0039]` |
| BSI's live rule file unavailable or unusable | Bundled copy, `warn` log; the findings say so `[ADR-0061]` |
| BSI's live taxonomy mapping unavailable or unusable | Bundled copy, `warn` log `[ADR-0070]` |
| A tab with an older release is open during a database upgrade | "App update available" in both tabs, `warn` log `Database update: …`; goes on once the older tab is closed or reloaded `[ADR-0004]` |
| IndexedDB quota exceeded | Warn + guide to export; never drop data `[ADR-0004]` |
| Invalid uploaded OSCAL | Unparseable / wrong type / non-1.x: reject with clear error, nothing stored `[ADR-0003, ADR-0007]`. Schema-invalid but parseable: stored, warning toast + badge, blocked as workflow input until fixed `[ADR-0040]` |
| "Load example environment" fails (e.g. stale chunk after a deploy) | Red toast + `error` log `Example asset workspace could not be loaded`; nothing written (if only storing the documents failed, the assets are there; load again with Merge); `getExampleLoadStats().failures` counts it; a reload fetches the new chunk `[ADR-0042]` |
| External viewer unavailable | Catalogs stay readable on TALOS's own catalog page `[ADR-0047]` |
| Corrupt/incompatible stored record | Isolate record, surface error, allow export of the rest |
| Invalid / unreadable stored user settings | Defaults are used, boot continues; `warn`/`error` log with `ADR-0041`; the stored row is kept until the next save `[ADR-0041]` |
| Invalid settings file uploaded | Refused as a whole with localized `<field>: <reason>` lines; current settings unchanged `[ADR-0041]` |

## Health metrics (final report, T-506)
Change-failure rate and MTTR tracked from CI + release history.

## Optional chaos experiments (T-507)
Build-step kill, network delay on library fetch, dependency failure — offered after completion.
