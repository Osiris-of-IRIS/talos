# ADR-0048: CI Checks on Pull Requests and Branches, Shared with the Deploy Gate

- **Status:** Approved — amended 2026-12-13 by ADR-0049 (Dependabot next to the report-only audit) and ADR-0074 (size check after the build); ADR-0092 adds a job for its companion on Windows, macOS, Ubuntu and Debian;
  amended 2026-12-24 (PO): that job runs on Apple silicon only when the companion, its test or `ci.yml` differs from `main`, as GitHub often has no such machine free;
  added 2026-12-26 (PO, ADR-0039): `library-drift.yml` checks the addresses of the BSI library every Monday; it only reports
- **Date:** 2026-12-13
- **Deciders:** Product owner (backlog "Add sensible CI checks to github", plan approved 2026-12-13),
  engineering (job layout, timeouts, artifact names)
- **Decided by:** product owner (which checks, when they run, audit report-only, branch protection
  left to the owner), engineering (everything marked as such)
- **Amends:** ADR-0002 §CI (the deploy workflow no longer defines its own gate)
- **Decision IDs:** ADR-0048 (references ADR-0001, ADR-0002, ADR-0018)

## Context

`deploy.yml` ran the full gate (lint, typecheck, harness, Vitest, Playwright, build) only on a push to
`main`, so a broken branch was found only after it had been merged.

## Decision

1. **`.github/workflows/ci.yml`** runs on `pull_request`, on pushes to every branch except `main`, and
   as a reusable workflow (`workflow_call`). Jobs run in parallel:
   - **static** — `npm run lint`, `npm run typecheck`, the traceability harness
     (`tests/test_harness/runner.py`) and its self-tests; uploads the harness JUnit report.
   - **unit** — `npm test` (Vitest); uploads `test-results/junit.xml`.
   - **e2e** — Playwright (Chromium); uploads the HTML report when it fails.
   - **build** — `npm run build`; uploads the Pages artifact only when the caller asks
     (`pages-artifact: true`).
   - **audit** — `npm audit --audit-level=high`, **report only** (`continue-on-error`), never blocks.
2. **`deploy.yml`** calls `ci.yml` with `pages-artifact: true`; `deploy` needs it, so `main` deploys
   only after the same gate passed. No gate step is defined twice.
3. A newer run for the same workflow, event and branch cancels the older one. Every job has a timeout
   (15 min, e2e 20 min). *(engineering)*
4. **Branch protection** on `main` (require the CI jobs) is a repository setting the owner turns on;
   the workflows do not depend on it.

## Consequences

**Positive:** every pull request and branch shows lint/type/test/build status before merge; one
definition of the gate for CI and deploy; reports are downloadable from each run.
**Negative:** a branch with an open pull request runs CI twice (push and pull_request events);
`npm ci` runs in each job (cached, ≈30 s each) in exchange for parallel jobs; the audit result has to
be read, it never fails the run.

## Tests
TEST-CI-01 (`tests/tools/ciWorkflow.test.ts`) checks the triggers, every gate command, the report-only
audit, the timeouts and that `deploy.yml` reuses `ci.yml` instead of repeating the gate.
