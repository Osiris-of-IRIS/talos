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
`package-lock.json`, `engines.node`, and the Dependabot configuration. TEST-SMOKE-E2E-01
(`tests/e2e/runtimeSmoke.spec.ts`): runtime smoke over every route, page, editor and tab.

## Amendment 2026-12-13 — first Dependabot batch (PRs #17–#22, product owner: "merge them all")
- **Merged together** on one branch (React and React DOM must move together; ESLint 10 needs
  `eslint-plugin-react-hooks` 7 and `@eslint/js` 10, which the individual PRs lacked): React 19.3,
  React DOM 19.3, `@types/react(-dom)` 19, ESLint 10.17, `@eslint/js` 10, `eslint-plugin-react-hooks`
  7.1, `eslint-plugin-react-refresh` 0.5, `@types/node` 26, and six GitHub Actions updates.
- **Code changes:** `JSX.Element` → `React.JSX.Element` in two tests (React 19 types drop the global
  `JSX`); three dead assignments removed (ESLint 10's `no-useless-assignment`).
- **Hook lint rules** *(engineering)*: only `rules-of-hooks` (error) and `exhaustive-deps` (warn),
  as before. react-hooks 7's React-Compiler rules (`set-state-in-effect`, `refs`, `immutability`, …;
  27 findings) are not enabled: TALOS does not use the compiler and the flagged patterns behave
  correctly; adopting them is a proposed follow-up.
- **Runtime check:** TEST-SMOKE-E2E-01 opens every route, read page, editor and tab and fails on
  any console error or uncaught page error; it and the full E2E suite pass on the dev server and on
  the production build (`vite preview`). `act(...)` warnings in unit tests: 11 (were 14 on React 18).
- **Bundle:** app shell 193.9 KB gzip (+22.8 KB, mostly React DOM 19) — inside the 250 KB budget.

## Amendment 2026-12-21 — second Dependabot batch (PRs #45–#47, product owner: "check the dependabot findings")
- **Merged together:** the minor/patch group (#45) and jsdom 25 → 31 (#47).
- **jsdom 31 follows browsers more closely:** fields in a hidden tab panel cannot take focus. Two tests
  used fields of a tab that was not open; they now open the tab first. No app change.
- **TypeScript 7 (#46) is held back** *(engineering)*: `typescript-eslint` supports TypeScript < 6.1 only,
  so `npm ci` fails. Dependabot ignores `>=6.1`; TEST-DEPS-01 fails when `typescript-eslint` raises its limit.

## Amendment 2026-12-25 — TypeScript 6 (PR #1, product owner: "check out the typescript bump PR")
- **TypeScript 5.9 → 6.0.** It refuses `baseUrl`, which TypeScript 7 removes; `paths` in `tsconfig.app.json` is relative now. The option that only
  silences the error (`ignoreDeprecations`) is not used. No source changes.
- *(engineering)* Declared as `~6.0.3`: `^` would allow 6.1, which `typescript-eslint` cannot be installed with. TEST-DEPS-01 checks both.
