# ADR-0049: Toolchain Upgrade (Vite 8, Vitest 5, React Router 7) and Dependency Hygiene

- **Status:** Approved
- **Date:** 2026-12-13
- **Deciders:** Product owner (follow-up ticket "fix the audit findings", answers of 2026-12-13 to
  Q1–Q3), engineering (version ranges, commit split)
- **Decided by:** product owner (scope, regenerated lockfile, audit stays report-only + Dependabot),
  engineering (everything marked as such)
- **Amends:** ADR-0002 (toolchain versions: Vite 8, React Router 7), ADR-0048 (adds Dependabot next
  to the report-only audit)
- **Decision IDs:** ADR-0049 (references ADR-0001 for the test gate, ADR-0002, ADR-0048)

## Context

`npm audit` on `main` (2026-12-13) reported 25 findings (3 critical, 10 high). 17 had non-breaking
fixes; the rest needed major upgrades: `vite` (≤ 6.4.3, via esbuild), `vitest` (≤ 4.1.10, via
tinypool/vite-node) and `react-router` (all of 6.x: ReDoS in route matching, open redirect via
`<Link>`; the SSR-hydration and `redirect()` advisories do not apply to a client-only SPA).

## Decision

1. **Upgrade in three steps, one pull request** (PO Q1): non-breaking fixes → `vite` ^8.4,
   `vitest` ^5.1, `@vitejs/plugin-react` ^6.3 → `react-router-dom` ^7.18.7. No source changes were
   needed; every gate (lint, typecheck, harness, Vitest, Playwright, build) passed at each step.
2. **The lockfile is regenerated** (PO Q2): npm cannot resolve the major upgrades against the old
   lock, so every transitive dependency moves to its newest version within the existing ranges.
3. **`engines.node` is `>=20.19`**, Vite 8's minimum; CI stays on Node 24. *(engineering)*
4. **Audit stays report-only** (ADR-0048, PO Q3); **Dependabot** (`.github/dependabot.yml`) opens
   weekly grouped pull requests for npm and GitHub Actions, so fixes arrive as reviewable PRs that the
   CI gate checks.

## Consequences

**Positive:** `npm audit` = 0; build ≈ 0.8 s instead of 5.7 s (Vite 8 / Rolldown); app shell
168.8 KB gzip instead of 174.9 KB.
**Negative:** a large lockfile diff; React Router 7 and Vitest 5 change some defaults that TALOS
does not use today (data routers, browser mode) — new code should follow the v7/v5 docs; Dependabot
PRs need someone to merge them.

## Tests
TEST-DEPS-01 (`tests/tools/toolchain.test.ts`): toolchain majors in `package.json` and installed in
`package-lock.json`, `engines.node`, and the Dependabot configuration.
