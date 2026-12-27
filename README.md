# TALOS
**T**rust **a**nd **A**ssessment **L**ifecycle for **O**rganizational **S**ecurity.

A static, client-side web app (React + Vite + TypeScript, hosted on GitHub Pages) for the
information and cybersecurity compliance workflow based on [OSCAL](https://pages.nist.gov/OSCAL/)
artifacts. All data stays in the browser (IndexedDB) — no backend.

**▶ [Try TALOS in your browser](https://osiris-of-iris.github.io/talos/)**: nothing to install, and your data stays on your device.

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

Click **Load the example** ("Beispiel laden") on the homepage: it loads the Community Institute Auckland example organization shipped with the
app — 97 assets, six SSPs with their profiles, and assessment plans, results and POA&Ms for three of them (in German) — and
fetches the Grundschutz++ catalog, two mappings and the Passwortrichtlinie from the BSI library (about 8 MB, ADR-0081). The homepage
then leads to the **Management Dashboard** and the **star chart**. The same button is on the **Assets** page, which also saves and
loads a whole environment as a zip.

The **Library** also has NIST SP 800-53 with its baselines, CSF 2.0 and others, and the Australian ISM: choose the publisher in the filter (ADR-0112).

Then run the **SSP Bootstrap Assistant** (BSI-style) to generate one SSP per asset plus one for the ISMS and one for all information and data, each importing a
generated baseline profile (ADR-0053, ADR-0108). It asks once why a category without assets does not apply. Loading the example
into a non-empty workspace asks whether to replace or merge (ADR-0042). References between documents
(also BSI's own profiles) resolve by document-id and link; anything unresolved offers **Resolve…**
(ADR-0067).

For the big picture, import *Grundschutz++* and the two mappings from the **BSI library**, select the mappings under
**Mappings** and open the **star chart** (ADR-0075).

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
| `npm run check:size` | Size budget of the last build (ADR-0074); CI runs it |
| `npm run check` | lint + typecheck + test |
| `npm run check:library` | **Network, opt-in, not CI (weekly in `library-drift.yml`):** checks that every BSI library path and namespace CSV in `src/data/library-index.json` still resolves on BSI's live `main` |
| `npm run gen:library-index` | Regenerate the BSI library index, its ranking and remarks (add `-- --clone <dir>` to use a local clone) |

CI (`.github/workflows/ci.yml`, ADR-0048) runs lint, typecheck, the harness, Vitest, Playwright and the
build on every pull request and branch push; `main` deploys to GitHub Pages only after the same gate passed.

## BSI Stand-der-Technik-Bibliothek

TALOS reads catalogs, profiles and component-definitions from the
[BSI Stand-der-Technik-Bibliothek](https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek)
(content © BSI, licensed **CC-BY-SA-4.0**) directly from its live `main` branch, plus two
namespace CSVs (target-object categories, elementary threats). If BSI moves files upstream, TALOS
shows an error naming the file and URL instead of failing silently; maintainers run
`npm run check:library` and regenerate the index (see [`docs/ops.md`](docs/ops.md) and ADR-0039).
Mapping collections (ISO 27001 and IT-Grundschutz 2023 to Grundschutz++) open read-only under **Mappings** (`#/mappings`).
Once one is loaded, the catalog page shows the related controls of the other standard, and the mapping's **Coverage** tab
shows how far your SSPs cover that standard, also on the dashboard. "Covered by a broader requirement" needs your check:
it is never counted as fully covered (ADR-0073). The Grundschutz++ catalog is enough; the Kernel need not be imported.

Search the library by title, description, keyword, target group or norm, and filter by type, target group,
norm and keyword. Grundschutz++ comes first, then the documents other library documents use most (ADR-0065).
The **Groups** tab of the Kernel and Grundschutz++ catalogs shows BSI's taxonomy and filters by it (ADR-0070).
The **Controls** tab filters by security level, threats and BSI's other attributes; **Threats Addressed** on the dashboard links there for
each threat, and to the controls of each SSP (ADR-0097, ADR-0035).

BSI has rules of its own for OSCAL files. TALOS checks every library file, and every uploaded file with
BSI properties, against BSI's current rules. Findings open after the import as a list you can search and
filter, and stay on the document's **BSI rules** tab. They block nothing. Details: ADR-0061. Both show only with
the OSCAL option in the settings on.

## References between documents

TALOS finds the document a reference names by document-id, uuid, path, file name or title, first in your
workspace, then in the BSI library. What it cannot find is listed on the document's page as an open reference:
import it from the library with one click, or choose **Resolve…** and search all fitting documents. Until then the document is
not compliant and cannot be used in a later step (ADR-0067).

## Loading the same document again

TALOS keeps **one entry per OSCAL document** (ADR-0043). Adopting a library file or uploading a
file that is already in your workspace — recognized by its `document-ids`, otherwise its uuid or
library path — adds nothing if it is the same version and tells you so. If it is another version,
TALOS asks: **update the loaded one** (recommended — profiles, SSPs and component-definitions that
use it stay connected), **keep both**, or cancel. For catalogs and profiles the question lists the
new, removed, withdrawn and changed controls and the SSPs that use them. A removed control stays on your
SSP, greyed out as "No longer a requirement", and what you wrote for it can still be edited (ADR-0055). Entries that are the same document (kept versions,
or copies loaded before this rule) are marked in the lists with their versions. Artifacts created
in TALOS carry a TALOS document-id, so an exported file re-imports as the same document. Every changed version
is exported with a new root uuid; the document-id stays (ADR-0062).

Every save also gives a document a new version, in one of BSI's three ways (ADR-0072): the **timestamp** of the
save (default), an **automatic number** (`autosemver-1.2.0`) that grows with the size of the change, or
**manual**. Pick it next to a document's version, and for new documents in the settings.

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
those BSI publishes can also be opened in its Stand-der-Technik-Viewer (ADR-0008). A **Back-Matter** entry that names a document of your workspace leads to it.

## Assessment plans

**Assessment Plans** (`#/assessment-plans`) are created with the assistant: give the run a title,
pick the SSPs (one, an SSP group with its subgroups, an asset type, or all) and, if you like, narrow
the controls (a catalog or profile with or without its nested imports, methods, objectives,
responsible roles, BSI action words, component-definitions). You get one plan per SSP, all tagged
with the run's keyword; the list filters by it and downloads the whole run as a zip. Only
OSCAL-compliant SSPs can be planned. Each control's assessment objective and method come from the
plan (your edits), else the profile, else the catalog, else TALOS generates them from the control's
statement and its BSI action word; the table shows which. Write objectives, methods and instructions once on a
profile's **Modify** tab and every new plan uses them. In the plan editor you can also add controls of the SSP, tasks
with dates, dependencies and roles, and terms and conditions. Details: ADR-0057, ADR-0068.

**Assessment Results** (`#/assessment-results`): on a plan choose **Record results** (or record a
whole run from the plans list) and fill in, per control, the outcome (satisfied / not satisfied / not
assessed), the evidence, an optional link and the date. Lists and pages show the counts. Only
OSCAL-compliant plans get results. Details: ADR-0058.

**POA&M** (`#/poams`): a system has one. On assessment results choose **Create POA&M** (or create them for a whole run
from the results list): one item per control whose latest finding is not satisfied. After the next audit choose **Update
actions**: TALOS proposes what to close, to open again and to add, also for gaps the SSP names itself. Items are in order of
work: a control that another one requires comes first, then by BSI effort (0 first, then 1–5, then none). Set the owner, due
date and status per item. Closing needs proof; a risk is accepted by a person, with a reason and an end. For an unmet SOLLTE of BSI
open **Risks and approvals**: say whether it is not yet met or will not be met, analyse the risk of the latter, and record what the
management approves (BSI 300-1, annex 3). Details: ADR-0059, ADR-0101, ADR-0103.

**Risks** (`/risks`) is the register of all risks: TALOS names the processes and assets that need an analysis and proposes threats, the risk owner rates them and
authorizes the measures, the management approves what remains. Your own method (scales, matrix, limit) is set and approved there.

The **Dashboard** has five tabs: overview, risks, implementation, assessments and other standards. It names what waits for the management, and shows the risks today and after the
measures; point at a mark for details, click it for the documents behind it (ADR-0115). It opens with a ring of all SSPs: how much of each is implemented, and its open and overdue POA&M items as
marks on the rim. With more than 24 SSPs it shows SSP groups; click one to open it. The ring can be saved as a PNG (ADR-0076).
The page of an SSP begins with the same figures for that system; its controls can be filtered by status and BSI's attributes (ADR-0078, ADR-0097).

The page of a **catalog** shows each group as a cluster of stars, one per control; BSI's practices have the colour of their type.
**Show in the starchart** draws all its controls and their relationships (ADR-0080).

The tab Assessments shows, per SSP, how many required controls were satisfied or
not satisfied in their latest assessment within the last N months (set in ⚙️ Settings; "not applicable" ones are left
out unless they fail), how many are outdated or never assessed, and the open and overdue POA&M items. Details: ADR-0060.

## Business processes and protection need
Under **Business processes** you list what your organization does and how much protection it needs. TALOS proposes the need from the information types and passes it on
to the assets; you decide what to adopt, and update the SSPs on a click (ADR-0110). The example has seven processes.

## Responsibilities
The **SSP Bootstrap Assistant** asks who is responsible for each practice (BSI) or family (NIST), and for the parts of it. It writes the answer into the profiles
and SSPs. The asset list may have a column `responsible`. **Responsibilities** shows who does what and what has nobody. There you also keep the list of people,
save a file for each of them, and load their answers as proposals (ADR-0099, ADR-0100).

Anybody else can fill in **Excel**: save one or several SSPs as a file, and load it again. Each change is a proposal (ADR-0109).

## AI clients and assessment tools
Claude Code, Codex and scanners can look things up in TALOS and propose changes; you accept or reject them in the settings, tab "Automation". They read
only what you share. Claude Code or Codex can also audit a system by its assessment plan (ADR-0104). Beside your documents you can ask an AI model about them: one on your computer (Ollama, LM Studio, llama.cpp, vLLM) or one of Anthropic, OpenRouter or OpenAI with your own key (ADR-0116). See [docs/automation.md](docs/automation.md) (ADR-0092).

## Settings

The ⚙️ page (`#/settings`) holds every per-user preference: language, theme, your default creator
identity (name, email, party UUID — added to every new artifact you create) and whether new SSPs
get a `this-system` component (default on), and for how many months an assessment counts as current
on the dashboard (default 12), and whether to show OSCAL details such as compliance badges and what each document, tab and
assistant is in OSCAL (default off; a document that is not compliant is always marked, ADR-0066, ADR-0084). Changes apply immediately. **Download settings** saves
them as `talos-settings-<date>.json`; **Upload settings** restores such a file (all settings are
replaced; invalid files are refused with an explanation and change nothing). Settings live in your
browser only — download them before clearing site data. Details: ADR-0041,
[`docs/technical_design.md`](docs/technical_design.md) §11a.

## Project status

Implementation status is tracked per-feature in [`docs/feature_registry.yaml`](docs/feature_registry.yaml)
and per-test in [`tests/tests.yaml`](tests/tests.yaml). See [`todo.md`](todo.md) for the current backlog.
