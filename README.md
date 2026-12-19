# TALOS

**T**rust **a**nd **A**ssessment **L**ifecycle for **O**rganizational **S**ecurity.

A static, client-side web app (React + Vite + TypeScript, hosted on GitHub Pages) for the
information and cybersecurity compliance workflow based on [OSCAL](https://pages.nist.gov/OSCAL/)
artifacts. All data stays in the browser (IndexedDB) — no backend.

See [`mission-statement.txt`](mission-statement.txt) for the full feature set, and
[`docs/technical_design.md`](docs/technical_design.md) / [`docs/adr_registry.md`](docs/adr_registry.md)
for architecture and decisions.

## Quick Start

Requires Node.js >= 20.19 (Vite 8; CI uses Node 24).

```bash
npm install
npm run dev        # start the dev server (http://localhost:5173)
```

### Try it

Open **Assets** (`#/assets`) and click **Load example environment** ("Beispielumgebung laden"):
it loads the RecPlast example organization (97 assets, 26 asset types) shipped with the app — no
upload, no network. Then adopt *Grundschutz++* in the **BSI Library** and run the **SSP Bootstrap
Assistant** (BSI-style) to generate one SSP per asset plus an ISMS-wide SSP, each importing a
generated baseline profile for its target-object category (ADR-0053). Loading the example
into a non-empty workspace asks whether to replace or merge (ADR-0042). References between documents
(also BSI's own profiles) resolve by document-id and link; anything unresolved offers **Resolve…**
(ADR-0054).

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

CI (`.github/workflows/ci.yml`, ADR-0048) runs lint, typecheck, the harness, Vitest, Playwright and the
build on every pull request and branch push; `main` deploys to GitHub Pages only after the same gate passed.

## BSI Stand-der-Technik-Bibliothek

TALOS reads catalogs, profiles and component-definitions from the
[BSI Stand-der-Technik-Bibliothek](https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek)
(content © BSI, licensed **CC-BY-SA-4.0**) directly from its live `main` branch, plus two
namespace CSVs (target-object categories, elementary threats). If BSI moves files upstream, TALOS
shows an error naming the file and URL instead of failing silently; maintainers run
`npm run check:library` and regenerate the index (see [`docs/ops.md`](docs/ops.md) and ADR-0039).
Mapping collections are listed but not supported yet.

## Loading the same document again

TALOS keeps **one entry per OSCAL document** (ADR-0043). Adopting a library file or uploading a
file that is already in your workspace — recognized by its `document-ids`, otherwise its uuid or
library path — adds nothing if it is the same version and tells you so. If it is another version,
TALOS asks: **update the loaded one** (recommended — profiles, SSPs and component-definitions that
use it stay connected), **keep both**, or cancel. For catalogs and profiles the question lists the
new, removed, withdrawn and changed controls and the SSPs that use them. A removed control stays on your
SSP, greyed out as "No longer a requirement", and what you wrote for it can still be edited (ADR-0055). Entries that are the same document (kept versions,
or copies loaded before this rule) are marked in the lists with their versions. Artifacts created
in TALOS carry a TALOS document-id, so an exported file re-imports as the same document.

## OSCAL compliance

Files TALOS writes carry `"$schema"` and are validated against the official NIST OSCAL 1.2.3 JSON
schemas, vendored in [`schemas/oscal/1.2.3/`](schemas/oscal/1.2.3/MANIFEST.json) (sha256-pinned) and
compiled into validators at build time, so the page's Content-Security-Policy stays strict. A
non-compliant artifact can still be downloaded as a draft (`…-draft.json`, same content) after a
warning that names every non-compliant field, but only compliant artifacts can be used as input to
later steps (ADR-0040). On top of the schema, TALOS requires a resolvable import-profile on every
SSP (listed like a schema issue). A missing creator with name and email (ADR-0019) is shown as a
warning only: it never blocks a download or the use of an artifact as an input.

## Artifact pages

Every catalog, profile, component-definition and SSP opens on the same tabbed page (ADR-0047):
**Metadata** first, **Back-Matter** last, the type's own tabs between — e.g. a profile has
*Imports* (catalogs, profiles or single controls), *Groups* (merge structure and your own groups) and
*Modify* (the resolved controls with parameter values and alters, shown as tailored). A profile's
values and alters also appear wherever its controls are shown, e.g. in an SSP that imports it. Editors use the same tabs, with
*Save* below. A link can open any tab: `#/profiles/<uuid>?tab=modify`. Catalogs are read-only and
can also be opened in the external Stand-der-Technik-Viewer.

## Settings

The ⚙️ page (`#/settings`) holds every per-user preference: language, theme, your default creator
identity (name, email, party UUID — added to every new artifact you create) and whether new SSPs
get a `this-system` component (default on). Changes apply immediately. **Download settings** saves
them as `talos-settings-<date>.json`; **Upload settings** restores such a file (all settings are
replaced; invalid files are refused with an explanation and change nothing). Settings live in your
browser only — download them before clearing site data. Details: ADR-0041,
[`docs/technical_design.md`](docs/technical_design.md) §11a.

## Project status

Implementation status is tracked per-feature in [`docs/feature_registry.yaml`](docs/feature_registry.yaml)
and per-test in [`tests/tests.yaml`](tests/tests.yaml). See [`todo.md`](todo.md) for the current backlog.
