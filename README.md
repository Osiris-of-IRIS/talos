# TALOS

**T**rust **a**nd **A**ssessment **L**ifecycle for **O**rganizational **S**ecurity.

A static, client-side web app (React + Vite + TypeScript, hosted on GitHub Pages) for the
information and cybersecurity compliance workflow based on [OSCAL](https://pages.nist.gov/OSCAL/)
artifacts. All data stays in the browser (IndexedDB) — no backend.

See [`mission-statement.txt`](mission-statement.txt) for the full feature set, and
[`docs/technical_design.md`](docs/technical_design.md) / [`docs/adr_registry.md`](docs/adr_registry.md)
for architecture and decisions.

## Quick Start

Requires Node.js >= 20.

```bash
npm install
npm run dev        # start the dev server (http://localhost:5173)
```

### Try it

Open **Assets** (`#/assets`) and click **Load example environment** ("Beispielumgebung laden"):
it loads the RecPlast example organization (94 assets, 23 asset types) shipped with the app — no
upload, no network. Then adopt *Grundschutz++* in the **BSI Library** and run the **SSP Bootstrap
Assistant** (BSI-style) to generate one SSP per asset plus an ISMS-wide SSP. Loading the example
into a non-empty workspace asks whether to replace or merge (ADR-0042).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build static assets to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run test` | Unit/component tests (Vitest) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:e2e` | End-to-end tests (Playwright) |
| `npm run test:harness` | Traceability & golden-data gate (`tests/test_harness/runner.py`, requires `pip install -r tests/test_harness/requirements.txt`) |
| `npm run check` | lint + typecheck + test |
| `npm run check:library` | **Network, opt-in, not CI:** checks that every BSI library path and namespace CSV in `src/data/library-index.json` still resolves on BSI's live `main` |
| `npm run gen:library-index` | Regenerate the BSI library index (`> src/data/library-index.json`; add `-- --clone <dir>` to use a local clone) |

## BSI Stand-der-Technik-Bibliothek

TALOS reads catalogs, profiles and component-definitions from the
[BSI Stand-der-Technik-Bibliothek](https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek)
(content © BSI, licensed **CC-BY-SA-4.0**) directly from its live `main` branch, plus two
namespace CSVs (target-object categories, elementary threats). If BSI moves files upstream, TALOS
shows an error naming the file and URL instead of failing silently; maintainers run
`npm run check:library` and regenerate the index (see [`docs/ops.md`](docs/ops.md) and ADR-0039).
Mapping collections are listed but not supported yet.

## OSCAL compliance

Files TALOS writes carry `"$schema"` and are validated against the official NIST OSCAL 1.2.3 JSON
schemas, vendored in [`schemas/oscal/1.2.3/`](schemas/oscal/1.2.3/MANIFEST.json) (sha256-pinned) and
compiled into validators at build time, so the page's Content-Security-Policy stays strict. A
non-compliant artifact can still be downloaded as a draft after a warning that names every
non-compliant field, but only compliant artifacts can be used as input to later steps (ADR-0040).

## Project status

Implementation status is tracked per-feature in [`docs/feature_registry.yaml`](docs/feature_registry.yaml)
and per-test in [`tests/tests.yaml`](tests/tests.yaml). See [`todo.md`](todo.md) for the current backlog.
