# TALOS — Technical Design

> **TALOS** — Trust and Assessment Lifecycle for Organizational Security.
> A **static, client-side** web app (GitHub Pages) for the OSCAL-based compliance workflow.
> This document is the technical anchor; every decision here traces to an ADR
> (`decision_ids`). See `docs/adr_registry.md`.

**Status:** Draft (pending principal-engineer review, T-017) · **Date:** 2026-07-02

---

## 1. Purpose & scope

TALOS lets users create, edit, and run compliance workflows over OSCAL artifacts entirely in
the browser. Priority capabilities: **component-definitions** and **SSPs**, reachable from a
**landing page**, using OSCAL sources that are either **uploaded** by the user or drawn from the
**BSI Stand-der-Technik-Bibliothek** (read at startup).

**In scope (v1):** landing page; component-definition and SSP CRUD + OSCAL round-trip; profile
CRUD (control tailoring); BSI library browse/adopt; upload/download + workspace export/import;
management dashboard; two assistants. **Deferred:** milestones, deviations and risk
characterization in the POA&M editor (ADR-0059); PWA/offline; multi-version OSCAL
conversion; File System Access API.

---

## 2. Architecture overview `[ADR-0002]`

Single-page **React + TypeScript** app built by **Vite** to static assets, deployed to
**GitHub Pages** via GitHub Actions. No backend, no database. Only external network call:
read-only fetch of the BSI library `[ADR-0005]`. User data stays on-device in **IndexedDB**
`[ADR-0004]`.

```mermaid
flowchart TB
  subgraph Browser
    UI[React UI / hash router]
    Shared[Shared: markup render, entity-search, i18n, theme]
    Models[OSCAL models + schema compliance\nbuild-time Ajv validators]
    Store[Persistence service]
    IDB[(IndexedDB)]
    UI --> Shared --> Models
    UI --> Store --> IDB
    Models <--> Store
  end
  BSI[(BSI library\nraw.githubusercontent)] -->|fetch read-only| Store
  UI -->|open new tab| Viewer[Stand-der-Technik-Viewer]
  UI -->|upload/download| Files[(OSCAL JSON files)]
```

**Layered structure**

| Layer | Modules | Responsibility |
|---|---|---|
| **UI** | `src/features/*`, `src/app/` (shell, router, landing) | Views, editors, navigation `[ADR-0002,0006]` |
| **Shared** | `src/shared/*` | markup render `[ADR-0009]`, entity-search `[ADR-0013]`, i18n `[ADR-0012]` (texts loaded per language, references to terms resolved: `locales.ts`, `[ADR-0074, ADR-0083]`), theme/tokens `[ADR-0010]`, icons `[ADR-0011]` (`src/shared/icon/`), form fields (`src/shared/form/`), logging, `useUserSettings` `[ADR-0041]` |
| **User settings** | `src/models/userSettings.ts` (schema, defaults, validation, migration, file format), `src/data/userSettingsStore.ts` (load/persist/live updates, import/export, logs, metrics), `src/shared/useUserSettings.ts` | every per-user preference: language, theme, default creator, SSP `this-system` default, OSCAL expert option `[ADR-0066]`, version strategy `[ADR-0072]`, homepage `[ADR-0081]`, panel `[ADR-0113]` `[ADR-0041]` (§11a) |
| **Domain** | `src/models/*` | OSCAL base + per-type models, codecs, export document, compliance model + lazily loaded schema validators `[ADR-0003,0007,0040]` |
| **Data** | `src/data/*` | IndexedDB repositories, file I/O, library loader `[ADR-0004,0005]` |
| **State** | `src/stores/*` (Zustand) | UI/workspace state synced to repositories |

---

## 3. Technology stack & dependencies

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript | Strict mode |
| UI | React 19 | Function components + hooks `[ADR-0049]` |
| Build | Vite 8 | `base: '/talos/'` for Pages; Node ≥ 20.19 `[ADR-0049]` |
| Routing | React Router 7 **`createHashRouter`**, one route around `<Routes>` | Static-host deep links; can stop a navigation `[ADR-0002, ADR-0096]` |
| State | **Zustand** | Light stores, IndexedDB-synced (Q5) |
| Schema validation | **Ajv 8 standalone code**, generated at build time (`tools/oscalValidators.mjs`, Vite/Vitest plugin, `virtual:oscal-validator/<type>`) — no runtime compilation (CSP) | Vendored NIST OSCAL v1.2.3 JSON schemas (draft-07), `schemas/oscal/1.2.3/` + `MANIFEST.json` (sha256) `[ADR-0040]` |
| Persistence | **IndexedDB** (`idb` wrapper) | `[ADR-0004]` |
| Zip (workspace bundle) | a small zip lib (e.g. `fflate`) | export/import-all (Q8) |
| Markdown | dependency-free renderer (optionally `marked`+`DOMPurify`, constrained) | `[ADR-0009]` |
| Charts (Management Dashboard) | Plain elements and SVG, no library | Bars, matrix and ring with the tokens of ADR-0010 `[ADR-0115]` |
| Tests | Vitest 5 + React Testing Library; Playwright (E2E); `runner.py` (YAML/golden) | `[ADR-0001, ADR-0049]` |

Dependency manifest lives in `package.json` (T-023); Python-side harness deps in
`tests/test_harness/requirements.txt`.

---

## 4. OSCAL data model `[ADR-0003, ADR-0007]`

Shared **`OscalArtifact`** base (`uuid`, `metadata`, `back-matter`) extended per type:
`Profile`, `ComponentDefinition`, `SystemSecurityPlan`, `AssessmentPlan`, `AssessmentResults`,
`PlanOfActionAndMilestones`. See ADR-0003 for the type sketch.

- **Envelope codec:** maps the single-key OSCAL wrapper (`{"component-definition": …}`) ⇄ typed
  model in one place.
- **Shared sub-models & editors:** metadata (roles/parties/props/links/revisions/document-ids),
  back-matter (resources/rlinks/citations), props/links helpers, document-ids (bare-uuid scheme).
- **Validation (ADR-0040):** one notion of "valid" — an artifact is *compliant* when its export
  document (`buildExportDocument`: oscal-version normalized, empty arrays dropped, `"$schema"`
  first) validates against the vendored NIST 1.2.3 JSON schema of its model (catalog, profile,
  component-definition, SSP, assessment plan, results, POA&M). `src/models/compliance.ts` turns Ajv
  errors into issues (JSON pointer, OSCAL path with numbered items + hints, reason code + params),
  `src/data/complianceCheck.ts` runs and memoizes checks, adds the **TALOS rules** on top of the
  schema (`src/data/talosRules.ts`: every import must name a document that can be found — an error, ADR-0067 §3; creator for every
  model and ids that occur twice, except in resolved catalogs (ADR-0088) — *warnings* that never affect compliance or the gate; ADR-0040 §1a, PO 2026-12-05/06;
  issues tagged `source: schema|talos` and `severity`), logs and counts them; the UI
  (`src/features/shared/compliance/`) renders badges, issue lists, the draft-export dialog and the
  blocked-input notice, all localized (`src/shared/complianceMessages.ts`). Uploads/adoptions are
  validated but never rejected for schema reasons (flagged instead).
  Authoring/export = **v1.2.3** (`OSCAL_AUTHORING_VERSION`, single source); import accepts any
  1.x without auto-conversion: other 1.2.x patches silently (info log), 1.0/1.1/other minors and a
  missing version with a localized warning, non-1.x rejected. Upload and library adopt share one
  policy helper (`src/data/importVersionPolicy.ts`, outcome counters) `[ADR-0007 amended 2026-11-16]`.
  Component-type suggestions follow the NIST 1.2.3 list (15 values) with localized descriptions
  (`src/models/componentTypes.ts`).
- **Control references:** IDs resolved to titles when the catalog is cached; full viewing is
  offloaded to the external viewer `[ADR-0008]`. A control is named by its OSCAL `label` prop
  (class-less first), else its id — the same for groups, decided only in `src/models/readableId.ts`; inline references go through `<ControlRef>` (label, id on
  hover), never the raw `control-id` — BSI's new ids are `_{uuid}` `[ADR-0016 §6, ADR-0021]`.
- **Composition:** component-definitions compose others via `import-component-definition` —
  resolved/unresolved refs, cycle protection, read-only transitive view, back-matter reference
  export `[ADR-0014]`; a core part of the priority component-definition feature (IMPL-001).
- **Identity & versioning (ADR-0043):** a document is identified per artifact type by
  `metadata.document-ids` (any shared scheme+identifier), else its uuid (incl. the uuids a record was
  loaded from, `StoredArtifact.identity.sourceUuids`), else its BSI library path; publisher
  document-ids are authoritative. A version = `metadata.version` + the `last-modified` instant.
  `src/models/artifactIdentity.ts` (pure, reused by #8), `src/data/identityImport.ts` (the one
  import path for upload and adopt). TALOS writes a document-id (scheme
  `https://www.ietf.org/rfc/rfc9562` as BSI, identifier = a uuid; older records keep the former TALOS
  scheme) on everything it creates and on every upload/adopt without one. Document-ids match by
  identifier, whatever the scheme `[ADR-0046]`.
- **Newer version published (ADR-0046):** library index entries carry document-ids, `version` and
  `last-modified`; `src/models/publishedVersion.ts` pairs a workspace record with its entry (same
  type; document-id, else library path) and marks it when the entry is newer. Shown as a list badge,
  a detail-page note with "Update from the library" (normal adopt, ADR-0043 dialog) and a status on
  library entries. No network request: as fresh as the bundled index.
- **Versions (ADR-0062):** the record's `uuid` is its key and never changes; `versionUuid` is the root uuid
  exports carry, new with every saved change. References between documents go by document-id. The same save
  (`ArtifactRepository.update`) sets `last-modified` and `metadata.version` by the version's own spelling:
  timestamp, autosemver or manual (`src/models/documentVersion.ts`) `[ADR-0072]`.
- **Updating a catalog or profile (ADR-0055):** the version dialog shows a preview
  (`src/data/updateImpact.ts`, comparison in `src/models/controlDiff.ts`, by control id only). An
  update keeps the controls it drops on the record (`StoredArtifact.removedControls`, never exported).
  `requirementStateResolver` (`src/data/requirementState.ts`) tells `required`, `withdrawn`, `removed`
  ("no longer a requirement": greyed out, still editable, not counted on the dashboard) and `unknown`
  apart, for SSPs (by import-profile) and component-definitions (by `source`); it resolves the baseline once and is the only place that decides this.
  `src/data/workspaceIndex.ts` builds the index it reads. `saveProfile` records controls deselected in
  TALOS the same way.
- **TALOS props & native fields (ADR-0044):** TALOS uses OSCAL's own field where one exists — a
  by-component's status is `implementation-status` (`{state, remarks?}`), which drives Control
  Coverage and "Apply to…". Data OSCAL has no field for is a prop with `ns` =
  `https://osiris-of-iris.github.io/talos/ns`: `source-component-definition-uuid`,
  `source-component-uuid`, `source-snapshot` (imported SSP component), `bootstrap-source`
  (`system-characteristics`; generated profile `metadata`, ADR-0053), `groups` (SSP `metadata`), `bootstrap-groups` (the ones the last bootstrap run chose, ADR-0087),
  `category-not-applicable` and `category-decided-on` (`system-characteristics` of the ISMS, ADR-0108).
  `src/models/talosProps.ts` is the only
  module that names them; readers ignore same-named props without that `ns` and keep them. NIST- and
  BSI-defined props keep no `ns`.
- **Library page (ADR-0065):** `src/features/library/librarySearch.ts` (pure) searches, filters and orders the
  index entries. Rank and use count come from `tools/libraryRank.ts` when the index is generated; remarks are
  a lazy file (`library-remarks.json`).
- **References (ADR-0067):** `src/data/referenceResolution.ts` finds what a reference names by earlier
  choice, document-id, root uuid, path, file name, title — workspace, then BSI library index.
  `src/data/artifactReferences.ts` lists every reference per type and which are open; `<OpenReferences>`
  shows them on read pages and in the assessment editors, `<ReferencePicker>` offers the fitting documents (`src/data/referencePicker.ts`).
  The compliance rule reads the same states; `src/data/workspaceDocuments.ts` reads the workspace once per change.
- **Starchart (ADR-0075):** `src/features/starchart/`: `graph.ts` (documents, groups, controls and relationships as galaxies,
  clusters, stars and edges) → `layout.ts` (positions, computed) → `render.ts` (canvas) ← `StarView.ts` (camera, input,
  animation) ← `StarchartPage.tsx`. The first two are pure; mapped controls go through `resolveMappings`.
- **Component source (ADR-0063):** an SSP component imported from a component-definition carries the OSCAL
  link `imported-from` to a back-matter resource with its document-ids; `src/data/componentSource.ts`
  resolves it (workspace, then BSI library). `<ComponentDefinitionReferences>` shows open ones with a
  one-click import.
- **Language & keywords (ADR-0045):** BSI writes them as metadata props (`language`, `keywords`);
  `src/models/documentProps.ts` reads them in any namespace and writes them in the TALOS namespace
  (editor and every export document, `buildExportDocument`). `<LanguageNote>` marks a document whose
  primary language differs from the UI's; library index entries carry both fields, and the library
  browser filters by keyword (ADR-0065).
- **Assessment plans (ADR-0057):** one plan per SSP (`import-ssp` via a back-matter resource), runs
  tagged by a keyword (`src/data/assessmentTags.ts`: filter, run zip). `src/data/assessmentPlanGeneration.ts`
  (pure) selects the SSP's still-required controls through the scope filters and copies each one's
  objective and method into `local-definitions/objectives-and-methods` by precedence manual → profile →
  catalog → generated (`objective-source` prop); `src/models/assessmentObjectives.ts` reads and generates
  the parts (method from the BSI action-word type, bundled `src/data/bsiActionWordTypes.json`) and
  merges generated ones into bootstrap profiles (`generated-by` prop). Pages in
  `src/features/assessmentPlans/` (list, assistant, read page, editor). SSPs are gate G9.
- **Assessment information (ADR-0068):** `src/models/assessmentParts.ts` edits objective and method parts,
  `src/features/shared/assessment/AssessmentFields.tsx` shows them — in plans, results and a profile's Modify tab
  (`<ProfileAssessment>`, stored as an alter). `src/models/assessmentTasks.ts`: a plan's tasks and terms;
  `src/models/assessmentSubjects.ts`: what a task looks at, and the plan's scope with it.
- **Assessment results (ADR-0058):** one document per plan (`import-ap`), copying the plan's objectives,
  reviewed controls and keyword; per control an outcome (`src/data/assessmentResultsGeneration.ts`):
  one observation (evidence, link, methods, date) and one finding (objective or statement target,
  satisfied / not-satisfied), tied by the `assessed-control` prop; `resultSummary` counts them. A tool is the origin of what it found;
  `src/data/assessorConflicts.ts` finds who assessed their own work. Pages in
  `src/features/assessmentResults/`; plans are gate G10.
- **POA&M (ADR-0059, ADR-0101):** one per SSP; an item per failed finding (copied with its observation) or known gap, with a risk (status, `deadline`, `risk-log`)
  and a remediation task that names the owner. `src/data/`: `poamGeneration.ts` (new documents and items), `poamOrder.ts` (prerequisites, then effort),
  `poamState.ts` (open, accepted, closed), `poamRows.ts` (rows, edits, counts), `poamDecisions.ts` (close with proof, accept a risk), `poamUpkeep.ts`
  (what the latest findings and the SSP ask for). Pages in `src/features/poams/`; `actions.ts` loads, gates (G11) and writes.
- **Risks of unmet controls (ADR-0103):** `src/data/riskApproval.ts` works out from the risk log what is next for each unmet SOLLTE (classify, analyse, decide, approved)
  and writes each step; `src/models/riskLevel.ts` has the scales. `RisksPage.tsx` is the page, `RiskNotice.tsx` the note on POA&M and SSP.
- **Risk register (ADR-0114):** `src/models/riskMethod.ts` (method as TALOS properties of the ISMS SSP), `managementApproval.ts` (`metadata.actions`), `threatGoals.ts` (BSI 200-3, table 1); `src/data/riskAnalysis.ts` (the analysis in OSCAL, shared with
  `riskApproval.ts`), `riskRegister.ts` (steps of a risk), `riskDrafts.ts` with `threatControls.ts` (proposals; the latter also for the dashboard), `riskRows.ts` (one list), `riskHome.ts` (where it is). Pages in `src/features/risks/`: `/risks`, `/risks/:poam/:key`.
- **Answer once (ADR-0102):** `src/features/ssps/fillSsp.ts` fills an SSP from the component-definitions of its components; `propagateChange.ts` also creates
  missing links; `uncoveredCategories` (`src/data/targetObjectHierarchy.ts`) finds BSI's categories without an asset.
- **Dashboard Assessment State (ADR-0060):** `src/features/dashboard/assessmentState.ts` (pure) takes the
  latest finding per SSP and still-required control across all results (results → plan → SSP) and
  buckets it: satisfied / not satisfied within `assessment.currentForMonths` (user setting, ADR-0041),
  outdated, never; plus open/overdue POA&M items per SSP.
- **BSI scope and taxonomy (ADR-0069, ADR-0070):** `src/models/scopeProps.ts` reads and writes a document's scope
  properties. `src/data/taxonomyLoader.ts` loads BSI's mapping of a catalog by document-id (live, else
  `schemas/bsi/taxonomy/`), `src/models/taxonomy.ts` matches it to groups; shown on the catalog's Groups tab.
- **Withdrawn controls (ADR-0055):** left out of every new selection (`activeControlEntries`); generators pass
  them as `withdrawnControlIds`, so a bootstrap re-run keeps those already there.
- **Fidelity:** unknown-but-spec-allowed fields (props/links/remarks) preserved on round-trip;
  unresolved cross-artifact refs kept verbatim, never dropped `[ADR-0014]`.

---

## 5. Persistence & data flow `[ADR-0004]`

**IndexedDB `talos`** — object stores: `mappingCollections` (v7, ADR-0071), `profiles`, `componentDefinitions`, `ssps`,
`assessmentPlans`, `assessmentResults`, `poams`, `libraryCache`, `unresolvedReferences`,
`settings`, `assets`, `assetTypes`, `targetObjectCategoryCache` (ADR-0026),
`threatCatalogCache` (ADR-0035), `sspGroups` (ADR-0037), `businessProcesses` and `informationRatings` (v8, ADR-0110). Each artifact record carries `origin`
(`user` | `imported` | `library`), `createdAt`, `updatedAt`.

**Flows**
- *Create/edit* → Zustand store → repository `put` → IndexedDB (draft-friendly; validation is
  non-blocking, run on demand + before export, Q6).
- *Upload* → envelope codec → identity decision (ADR-0043): new → store as `origin: imported`
  (uuid held by another document → new uuid); same document + version → nothing stored, "already
  loaded"; another version → dialog: update in place (record uuid kept) / keep both / cancel;
  several matches → keep both / cancel only → schema check; non-compliant → warning toast, badge, blocked as workflow input `[ADR-0040]`.
- *Download* → export document (`$schema`, normalized version, no empty arrays) → compliance check
  (schema + TALOS rules; the ADR-0019 creator is a warning): compliant downloads at once (with a
  warning toast if it has warnings), anything else
  only as a draft after a dialog naming every non-compliant field — **nothing blocks a download**
  (PO 2026-12-05); filename `<type>-<title-slug>-<uuid8>.json`, drafts `…-draft.json` (same content).
- *Use as input* (profile → SSP, catalog/profile → profile/assistants/bootstrap/component-definition
  source, component-definition → SSP/component-definition) → **compliance gate**: only compliant
  artifacts; consumption points G1–G8 in ADR-0040 §6.
- *Export/Import all* → **zip + `manifest.json`**, each entry standalone OSCAL (Q8).
- *Library* → loader fetches BSI content, caches in `libraryCache` (read-only) `[ADR-0005]`; adopt
  goes through the same identity decision as an upload (fresh record uuid, library path recorded)
  `[ADR-0043]`.
- *User settings* → one row (`settings`/`app`) holding the versioned `UserSettings`; validated and
  migrated on load, changed through `updateUserSettings`, downloadable/uploadable as
  `talos-settings-<date>.json` `[ADR-0041]` (§11a).
- *Asset list* → CSV-trio or workspace-JSON upload **replaces** `assets` + `assetTypes` in one
  transaction `[ADR-0026, ADR-0031]`. *Load example environment* (`#/assets`) lazy-loads the
  shipped Community Institute Auckland workspace (`src/data/examples/`, own chunk, no network) and, on a non-empty
  workspace, asks: **merge** (add missing `assetId` / asset-type `uuid`, keep every existing
  entry incl. edits) or **replace** (exactly the example); never duplicates `[ADR-0042]`. The example's profiles, SSPs and assessments come with it
  (`src/data/exampleDocuments.ts`, dates relative to today; built by `tools/gen-community-institute-example.mjs` from
  `tools/community-institute-example/content.ts`) `[ADR-0063]`.
- *Steps of the bootstrap assistant* `[ADR-0111]` → `useBootstrapStep.ts` (address), `BaselineStep.tsx` with `baselineChoice.ts`, then `ResponsibilityStep.tsx`; the input is in the page.
- *Panel beside the page* `[ADR-0113]` → `src/features/sidePanel/` (state in `usePanel.ts`, pages in `panelPage.ts`) over `src/data/relatedDocuments.ts`.
- *Libraries of other publishers* `[ADR-0112]` → `tools/otherLibraries.mjs` (which files) → `src/data/library-others.json` → `getLibraryManifest`; paths start with `nist/` or `ism/`.
- *Back-matter → document* `[ADR-0111]` → `src/data/backMatterTargets.ts` over `resolveReference`; shown only; a choice among several is saved like any resolved reference.
- *Bootstrap SSP groups* `[ADR-0087]` → `src/features/bootstrap/groupPlans.ts`: category or profile, asset type within; the uuid is
  computed from the key, so runs and workspaces share a group.
- *Bootstrap information types* → an asset's comma-separated `information-types`, else those of
  the assets at its location, else the assistant's default; the ISMS-wide SSP gets the union, so
  every SSP can pass the compliance gate `[ADR-0056]`. BSI-style adds one SSP for all of them (`bootstrap-source` = `information`) `[ADR-0108]`.
- *Protection need* `[ADR-0110]` → processes and ratings (`src/data/processStore.ts`) → proposals for assets (`src/models/needInheritance.ts`), taken over on a click →
  SSPs (`src/models/needInSsp.ts`) by the bootstrap (`applyPlans.ts`) or on a click (`src/features/processes/needInSsps.ts`).
- *Categories without assets* `[ADR-0108]` → `uncoveredCategories` (generator) → `src/data/categoryCheck.ts` (open, decided, outdated) with the decisions of
  `src/models/categoryDecisions.ts`, saved in the SSP of the ISMS by `src/data/categoryDecisionStore.ts`.

**Durability:** request `navigator.storage.persist()`; surface quota via `storage.estimate()`;
on quota error, warn + guide to export, never drop data.

---

## 6. BSI library integration `[ADR-0005, ADR-0008, ADR-0039]`

- **BSI's own rules (ADR-0061):** after an import of a BSI file, `src/data/bsiRules.ts` checks the file as
  received against BSI's live rule schema (bundled fallback: `schemas/bsi/`); `src/models/bsiFindings.ts`
  turns errors into findings, kept as `StoredArtifact.bsiCheck` and shown by `<FindingsPanel>`
  (`src/features/shared/bsiRules/`) in a dialog and a read-page tab. They only inform.

- **Source:** BSI's **live `main`** branch via `raw.githubusercontent.com` (PO decision Q1,
  ADR-0039); paths percent-encoded per segment (`libraryRawUrl`).
- **Manifest** (read through `src/data/libraryManifest.ts`): bundled `src/data/library-index.json`, generated by `tools/gen-library-index.mjs`
  (`--clone <dir>` from a local clone, or the GitHub Trees API) using the layout rules in
  `tools/libraryLayout.mjs`. Records `{ref, commit, namespaces, entries[{path, artifactType, title,
  category, sha, size, language?, keywords?}]}` (ADR-0045); `commit`/`sha` are the generating upstream state (informational, cache
  keys), not a content pin.
- **Upstream layout → categories (ADR-0039 §2):** `control_layer/**-resolved_catalog.json` and
  standalone catalogs → **Anwenderkatalog**; catalogs imported by a BSI profile → **Quellkatalog**;
  `-profile.json` → **Profil**; `implementation_layer/**-component_definition.json` →
  **Komponente**; `-mapping_collection.json` → **Mapping** (read-only since ADR-0071);
  assessment-layer suffixes → **Assessment** (anticipated). Default view: Anwenderkataloge,
  Komponenten and mappings; everything else through the type filter (ADR-0065). Adoptable kinds: catalog, profile,
  component-definition.
- **Namespaces:** `target_object_categories.csv` (ADR-0026) and `basethreats.csv` (ADR-0035) are
  located by file name at generation time and stored in the manifest's `namespaces`;
  `src/config.ts` derives their URLs and validates them at boot.
- **Startup:** load the *index* at start; fetch artifact bodies lazily on adopt; cache by
  `path`+`sha` (`libraryCache`).
- **Failure handling:** shared `src/data/upstreamFetch.ts` (see §8); a failure is a structured
  `UpstreamProblem`, logged with `decision_ids` and shown as a localized toast
  (`src/shared/upstreamMessages.ts`).
- **Drift check:** `npm run check:library` (network, opt-in, not CI; every Monday in `library-drift.yml`) verifies every indexed path
  and namespace URL still returns 200 on `main`; on failure regenerate the index and redeploy.
- **Provenance:** `origin: library`, read-only, muted-green dashed badge `[ADR-0010]`; **adopt**
  copies into the workspace as `origin: user` with a new `uuid` for tailoring — once per document
  (ADR-0043: same version → "already loaded", other version → update in place / keep both). A root `"$schema"`
  key in a BSI file is ignored on parse.
- **Catalog viewing:** read-only catalog page in TALOS (`#/catalogs/:uuid`, group tree + filterable
  control list) `[ADR-0047]`; the Stand-der-Technik-Viewer opens a document by its full address (`viewerHref`;
  of a control: `catalogLibraryPathOf`), only for what BSI publishes `[ADR-0008]`.
- **Attribution:** CC-BY-SA-4.0 surfaced in the library browser + README.

```mermaid
flowchart LR
  subgraph Upstream["BSI Stand-der-Technik-Bibliothek @ main"]
    CL[control_layer/] --- IL[implementation_layer/] --- NS[documentation/namespaces/*.csv]
  end
  GEN["tools/gen-library-index.mjs<br/>(libraryLayout.mjs)"] -->|maintainer| IDX[src/data/library-index.json]
  Upstream -.->|clone or Trees API| GEN
  CHK["npm run check:library"] -.->|HEAD every path| Upstream
  IDX --> CFG[config.ts namespace URLs]
  IDX --> LIB[Library page / libraryLoader]
  LIB -->|fetchUpstream| Upstream
  CFG -->|fetchUpstream| Upstream
  LIB & CFG -->|UpstreamProblem| UI[toast + logger decision_ids]
```

---

## 7. UI & navigation `[ADR-0006, ADR-0010, ADR-0011, ADR-0012]`

- **Shell:** hash router, top nav, theme toggle (`data-theme`, no media queries), i18n provider
  (**default German**, en available — Q9), toast/error surface.
- **Homepage** `[ADR-0081]`: `src/app/navigation.ts` puts every feature in one of three steps, for homepage and sidebar.
  `src/app/home/`: pure rules (`homeView`, `nextStep`, `recentDocuments`); start doors, workflow and first steps need only
  counts (`countWorkspace`); ring, next step and last documents are lazy chunks that read the documents.
- **Environment** `[ADR-0081]`: `src/data/libraryDocuments.ts` loads the BSI documents an environment names, `src/data/environment.ts`
  writes and reads the zip (lazy); `src/features/assets/environmentStore.ts` runs both and keeps the progress across pages.
- **Sidebar** `[ADR-0082]`: open, a rail of icons, or in a narrow window a menu over the page (`src/app/Sidebar.tsx`).
- **Editors:** hand-built bespoke editors for priority artifacts (Q4), reusing the shared
  metadata/back-matter panels; no generic schema-form dependency.
- **Common artifact page** `[ADR-0047]`: every read page and editor is `<ArtifactPage>` /
  `<ArtifactTabs>` (`src/features/shared/artifactPage/`) — shared header, then tabs: Metadata first,
  Back-Matter last, the type's own between (catalog: Groups · Controls; profile: Imports · Groups ·
  Modify; component-definition: Imports · Components · Capabilities (edited, ADR-0089); SSP: Import profile · System
  characteristics · System implementation · Control implementation). Opens on Metadata; `?tab=<id>`
  deep-links; panels mount on first open and stay mounted. Profile Groups/Modify edit `merge` and
  `modify` through the pure helpers in `src/models/profileTailoring.ts`; all of OSCAL's alters `[ADR-0089]`. Title and actions: `<ArtifactHeader>` `[ADR-0106]`.
- **Lists of the user's own data** `[ADR-0106]`: Assets (`AssetsTab.tsx`, `LoadTab.tsx`; pure filter `src/models/assetFilter.ts`, state in the address) and SSP groups
  (pure tree `src/data/sspGroupTree.ts`: an SSP stands in its innermost group). Suggested roles of the bootstrap: `src/models/roleSuggestions.ts` `[ADR-0107]`.
- **Cross-artifact references** `[ADR-0067]`: found by `src/data/referenceResolution.ts` (§ above). Open ones offer
  `<ResolveReferenceButton>` (adopt / choose / pick / upload / URL, with `exclude`/`admit` guards for cycles and the
  compliance gate; `src/features/shared/references/`), which binds the choice into the back-matter resource
  (`src/models/portableReferences.ts`). Downloads pass through `toPortableRecord` (`src/data/portableExport.ts`)
  before validation.
- **Profile resolution applies `modify`** `[ADR-0050]`: `resolveProfileEffectiveControls` selects
  the imported controls (imported profiles already tailored), then `applyProfileModify`
  (`src/models/profileModify.ts`, pure) applies the profile's alters and then its set-parameters.
  It returns the tailored set, the untailored selection (edited by the Modify tab) and diagnostics
  for unmatched entries. SSP views resolve a control through the import profile first
  (`resolveControlScoped`), component-definition views through the `source`.
- **Parameters and statements** `[ADR-0051]`: `src/models/paramResolution.ts` resolves an
  inserted param — by-component set-parameter → requirement set-parameter → the param's values
  (catalog/profile) → its choices (nested params resolved, depth ≤ 5) → its label → its id — and
  builds the statement tree as safe HTML. `<ControlDisplay full>` / `<Statement>` render it on read
  pages, the Modify tab and SSP requirements; lists and pickers keep the one-line form.
- **SSP parameter values** `[ADR-0051 §6–§8]`: each by-component sets the params its control leaves
  open (`<ByComponentParams>`, helpers in `src/models/sspParameters.ts`); values with a profile or
  catalog value are read-only. TALOS rule `param-value-not-a-choice` / `param-too-many-values`
  (warning) checks SSP values against the choices — the SSP compliance context now also reads the
  workspace catalogs.
- **Shared widgets:** markup renderer `[ADR-0009]`, entity-search over IndexedDB `[ADR-0013]`.
- **Management Dashboard** (`/dashboard`, `[ADR-0034]`): `useDashboardData.ts` loads everything once; the page has five
  tabs `[ADR-0115]`: Overview (ring, `WaitingCard`), Risks (`riskOverview.ts` over the rows of the register), Implementation (Control Coverage, Threats Addressed
  `riskCoverage.ts` `[ADR-0035]`), Assessments `[ADR-0060]`, Standards `[ADR-0073]`. Each has a pure aggregation module, bars from `parts.tsx` and a table. Control Coverage counts each control by its least complete status; Threats Addressed shows
  **averages** per SSP, since one system can handle a threat that another does not;
  its table by threat links to the controls in the catalog and in each SSP. What counts (missing, additional, failed) comes from
  `src/data/sspRequirements.ts` and `failedControls` `[ADR-0098]`.
- **Document lists (ADR-0077):** `src/features/shared/artifactList/` is the page and row of all eight; `useSspPostures.ts` gives the SSP
  list the numbers of the ring.
- **Ring (ADR-0076):** `posture.ts` (pure) turns coverage and assessment into segments (SSPs, above 24 SSP groups) and figures;
  `src/shared/ring/` draws them as SVG (`geometry.ts` pure, `AstrolabeRing.tsx`, `exportPng.ts`), so other
  pages can use it.
- **Leaving a page (ADR-0096):** `src/shared/unsavedChanges.ts` (what pages report), `src/app/LeaveGuard.tsx` (asks), `src/app/keepFocus.ts`
  (focus between pages).
- **Keeping the workspace (ADR-0094):** `src/data/persistence.ts`, asked from `main.tsx` after the first render; shown by `KeepData.tsx`.
- **FAQ (ADR-0093):** `src/features/faq/`: `entries.ts` (categories, order, links), texts in `src/locales/faq.{de,en}.json`, loaded with the page.
- **Excel round trip (ADR-0109):** `src/data/xlsxWrite.ts`, `xlsxRead.ts` (files, nothing about SSPs) → `src/features/ssps/excel/`: `rows.ts` (an SSP as rows), `save.ts`, `load.ts` (compares file, saved
  state and TALOS; makes proposals), pages. Accepted by `src/features/automation/accept.ts`, one version per file and SSP.
- **Responsibilities (ADR-0099, ADR-0100):** `src/models/responsible.ts` (lists and metadata together), `src/data/responsiblePlaces.ts` (every place of a document),
  `src/models/peopleParams.ts` (parameters that name people) → `src/features/bootstrap/responsibilities.ts` (plan) → `assignResponsibilities.ts` (writes).
  Overview: `src/data/responsibilityOverview.ts`. People: `src/data/peopleStore.ts` (row `people` in `settings`); files and answers:
  `src/features/responsibilities/exchange.ts` → proposals of the automation.
- **Automation (ADR-0092):** `src/features/automation/`: `companion.ts` (handshake, connection) or the chat (ADR-0116: `chat/store.ts` keeps conversation and confirmations, `providers.ts` finds models, with `localModels.ts` or through the companion, `conversation.ts` runs the steps, `adapters.ts` speaks the four interfaces) → `operations.ts` (checks, reads through
  `visible.ts`) → `store.ts` (proposals, sharing; row `automation` in `settings`) → `accept.ts` (writes, with an entry in `metadata.revisions`).
  Audits (ADR-0104): `auditPlan.ts` (what a plan asks for and what is open), `outcome.ts` (several reports, one outcome); the instruction for the AI is `tools/companion/prompts.json`.
  The companion: `tools/companion/`, made one file by `tools/companionFile.mjs`. For users: `docs/automation.md`.
- **Architecture (ADR-0091):** `src/features/architecture/`: `model.ts` (pure: assets → tree of places and hosts, connections, dependents, state)
  → `Drawing.tsx` (elements), `Connections.tsx` (SVG lines, measured), `AssetPanel.tsx` (facts, relations and their editor). Kinds: `src/data/assetKinds.ts`.
- **Notifications (ADR-0090):** `src/features/notifications/watch.ts` looks for a newer `version.json` and overdue POA&M items while TALOS is open;
  `src/data/notificationLog.ts` remembers what was told.
- **Star clusters (ADR-0080):** `groupStars.ts` counts, `src/shared/starCluster.ts` draws for catalog page and starchart; `src/data/practices.ts`
  says which of BSI's practices a group is; `<StarchartLink>` opens the starchart from a page and remembers the way back.
- **State of an SSP (ADR-0078):** `useSspState.ts` takes the numbers of one SSP from `useDashboardData`; `<SspStatePanel>` shows them above
  the tabs. The implementation status is read, written and reduced in `src/models/implementationStatus.ts`; `statusLook.ts` and
  `<StatusLabel>` (`src/shared/`) say how it looks.

---

## 8. Error handling, retry & observability `[ADR-0002]`

- **Config validation at startup:** a typed config schema is validated; invalid config fails
  fast with a clear **red** error (T-025).
- **BSI upstream fetch** (library artifacts + both namespace CSVs, `src/data/upstreamFetch.ts`):
  timeout + retry with backoff for network errors/5xx/408/429; other 4xx (a moved file → 404)
  fail immediately; degrade to cache with a **yellow** warning that says whether the file moved
  or the network failed; with no cache, raise `UpstreamLoadError` → **red** toast naming the
  resource and URL. Logged with `decision_ids [ADR-0039, ADR-0005]` and counted
  (`getUpstreamStats()`) `[ADR-0005, ADR-0039]`. Every live-fetch call site has a `.catch`; an
  `unhandledrejection` logger in `main.tsx` is the safety net.
- **Logging:** structured (JSON-shaped) log records via a logging util, each including
  `decision_ids` (ADR IDs), with an in-app ring buffer for diagnostics; **warnings yellow,
  errors red** in console + toasts.
- **Validation errors (ADR-0040):** non-blocking compliance badge + issue list per artifact (list
  rows, detail pages, editors — drafts debounced); at export the draft dialog is the explicit
  override path; nothing blocks a download (the SSP import-profile rule is a TALOS-rule error, the
  ADR-0019 creator a warning, ADR-0040 §1a); workflow inputs are gated (fail closed; warnings never
  block). Logged with `decision_ids: ["ADR-0040"]`, counted by `getComplianceStats()`.
- **Artifact identity (ADR-0043):** one `info` record `Artifact identity decision` per upload/adopt
  (`warn` for a conflict) with `source`, `type`, `decision`, `tier`, `outcome`, `matches`, `uuid`,
  `libraryPath`; counted by `getIdentityImportStats()` (by outcome and source).
- **Example asset workspace (ADR-0042):** one `info` record per load (`mode`, added/updated/
  skipped/removed/keptUserEdits per entity, totals, `durationMs`), `error` on failure; counted by
  `getExampleLoadStats()` (by mode only).

---

## 9. Security `[ADR-0002, ADR-0009, ADR-0030]`

- **XSS:** all OSCAL markup rendered through the single sanitizing renderer (HTML-escape →
  subset → link-URL allowlist); no raw HTML, no images `[ADR-0009]`. The subset now covers the
  full metaschema markup-line/markup-multiline set — headings, nested lists, code blocks,
  blockquotes, tables, specialized-character escaping, parameter-insertion placeholders — images
  stay excluded on the same XSS grounds `[ADR-0030]`.
- **Safe parsing:** uploaded JSON parsed defensively + schema-validated before use.
- **External links / hand-off:** `rel="noopener"` new-tab; viewer receives only public URLs.
- **Privacy:** no telemetry, no third-party calls except the read-only BSI fetch; all user data
  on-device.
- Full security notes in `docs/security.md` (T-016); security review T-502.

---

## 10. Performance budgets `[ADR-0002]`

| Metric | Budget (initial target) |
|---|---|
| App shell JS (gzip) | ≤ 250 KB |
| Time-to-interactive (landing, mid device) | ≤ 2.5 s |
| Open a large catalog/component-def render | ≤ 500 ms after fetch |
| IndexedDB list query (typical workspace) | ≤ 50 ms |

Techniques: route-level code splitting (the dashboard route and the per-model schema validators
are lazy chunks, ADR-0040; so is the shipped example asset workspace, ADR-0042), virtualized long lists, memoized markup rendering, incremental search
index. Tracked in `docs/performance.md` (T-016; ADR-0040 bundle/validation figures), verified T-503.

---

## 11. Configuration schema `[ADR-0002, ADR-0004]`

Runtime config, validated at startup — **built (T-025)**, `src/config.ts`:

```ts
interface TalosConfig {
  basePath: string;                 // Vite base, e.g. "/talos/" — a plain constant, not
                                     // import.meta.env.BASE_URL, since e2e specs import this
                                     // module directly under Node (no Vite env replacement there)
  library: {
    rawBase: string;                // raw.githubusercontent base, live `main` (ADR-0039)
    namespaces: {                   // repo-relative CSV paths, from library-index.json (ADR-0039)
      targetObjectCategories: string;
      threats: string;
    };
  };
  viewerUrl: string;                // Stand-der-Technik-Viewer base
  defaultLanguage: 'de' | 'en';     // 'de'
  oscalVersion: string;             // must equal OSCAL_AUTHORING_VERSION ('1.2.3')
  backMatter: {
    maxEmbeddedFileBytes: number;   // hard limit for base64-embedded files (default 5 MiB, ADR-0015)
  };
}
```

`validateConfig(config)` returns every violation found (not just the first); `main.tsx` calls it
against the single `TALOS_CONFIG` instance before mounting React. On failure it logs a structured
error (`src/shared/logger.ts`) and renders a plain-DOM fail-fast error screen
(`src/app/bootError.ts`) instead of the app — **fail fast, red error, halt boot**. The original
draft's `library.manifestUrl`/`liveRefresh`/`includeSourceCatalogs` fields were dropped from the
schema: nothing reads them yet (the library manifest is a bundled JSON import, and the
live-refresh/advanced-toggle defaults are still local component state) — adding validated-but-unused
config knobs would be premature; they can return if/when the library feature is refactored to
consume `TalosConfig`.

**Structured logging** (`src/shared/logger.ts`): `createLogger(version)` returns a logger whose
every record is `{ timestamp, level, message, decisionIds, version, context? }` — JSON-shaped,
carrying ADR references and the running app version (injected at build time from `package.json`
via `define: { __APP_VERSION__ }` in `vite.config.ts`/`vitest.config.ts`). Console output routes
to `console.info`/`warn`/`error` styled amber/red per ADR-0010's tokens; a capped 200-record
in-memory ring buffer stands in for a rotating file handler (there is no filesystem in a static,
client-side app) and is available for a future in-app diagnostics view. The app-wide singleton is
`src/shared/logger.ts`'s exported `logger`. BSI upstream failures (library + namespaces) log through it since ADR-0039; other pre-existing
warn/error paths (e.g. `fileIo`'s import warnings) are not yet retrofitted — follow-up work.

### 11a. User settings schema `[ADR-0041]`

Per-user preferences are **not** part of `TalosConfig` (build-time deployment config); they are
the versioned `UserSettings` record of the user-settings module:

```ts
interface UserSettings {            // src/models/userSettings.ts, USER_SETTINGS_VERSION = 1
  version: 1;
  language: 'de' | 'en';            // default DEFAULT_LANGUAGE ('de')                 (ADR-0012)
  theme: 'light' | 'dark';          // default: prefers-color-scheme, read once in JS  (ADR-0020)
  creator: {                        // default creator, '' = unset                      (ADR-0033)
    name: string;                   //   ≤ 500 chars, trimmed
    email: string;                  //   ≤ 500 chars, trimmed, no format check (ADR-0033 §5)
    uuid: string;                   //   '' or an OSCAL uuid (RFC 4122 v4/v5)
  };
  ssp: { seedThisSystemComponent: boolean }; // default true (PO 2026-12-05, ADR-0023 amendment)
  assessment: { currentForMonths: number };  // 1–120, default 12                    (ADR-0060)
  expert: { showOscalDetails: boolean };     // default false                        (ADR-0066)
  documents: { versioning: 'timestamp' | 'autosemver' | 'manual' };               // (ADR-0072)
  views: { homepage: 'auto' | 'path' | 'state'; sidePanel: boolean }; // default 'auto', true (ADR-0081, ADR-0113)
  notifications: { appUpdates: boolean; overdue: boolean }; // default false         (ADR-0090)
}
```

- **Storage:** IndexedDB `settings` store, row `app` (`{ key: 'app', ...UserSettings }`); no
  `DB_VERSION` bump. Legacy: v0 = the flat pre-ADR-0041 row (`creatorName`…) plus
  `localStorage['talos.theme']` — migrated on load, persisted once, legacy key removed.
- **Validation on boot:** `main.tsx` waits ≤ 1.5 s for `loadUserSettings()`; an invalid or
  unreadable record never halts boot — defaults are used, a `warn`/`error` with
  `decision_ids: ["ADR-0041"]` is logged and counted. (Contrast: an invalid *build* config halts
  boot, §11.)
- **File format** (download/upload): `{ "format": "talos-user-settings", "version": 1,
  "exportedAt", …UserSettings fields }`, ≤ 64 KiB; upload is all-or-nothing; unknown keys ignored
  with a warning; missing keys → defaults; newer version → refused. Problems are structured
  (`code`, dotted `path`, `params`) and localized (`settings_problem_*`, `settings_field_*`).
- **Live:** consumers use `useUserSettings()` (`useSyncExternalStore`); creation paths call
  `loadUserSettings()` at creation time. Metrics: `getUserSettingsStats()`.

---

## 12. Testing strategy `[ADR-0001]`

- **Unit/component** (Vitest + RTL): codecs, validators, renderer, search, editors.
- **Golden round-trip:** `import(json) → model → export(json)` deep-equals, per artifact type,
  fixtures in `tests/data/` (incl. sanitized BSI samples with attribution).
- **User settings (ADR-0041):** golden settings files in `tests/data/settings/` (valid, unknown
  keys, older version, invalid + `.expected.json`, newer version, malformed) — Vitest
  (TEST-USET-01) and the harness golden kind `talos-settings` (format marker, version vs.
  `USER_SETTINGS_VERSION`).
- **Contract/schema (ADR-0040):** golden fixtures validated with the production validators
  (TEST-SCHEMA-02: valid fixtures + deliberately invalid ones with golden `.expected.json`
  compliance reports); valid-by-construction contract for every factory/assistant/editor path
  (TEST-SCHEMA-06); harness `schema-snapshot` checks the vendored schemas' sha256 and `$id`.
- **E2E** (Playwright): landing → adopt-from-library → edit component-def/SSP → download.
- **YAML harness** (`tests/test_harness/runner.py`): executes `tests/tests.yaml`, validates
  golden/schema, emits JSON logs + JUnit XML.
- **CI gate:** `ci.yml` runs the full suite on every pull request and branch push; `deploy.yml`
  reuses it, so a failure blocks the Pages deploy `[ADR-0002, ADR-0048]`.

---

## 13. Deployment `[ADR-0002]`

GitHub Actions `[ADR-0048]`: `ci.yml` (pull requests, non-main branches, reusable) runs parallel jobs
— static (lint, typecheck, harness), unit (Vitest), e2e (Playwright), build, and a report-only
`npm audit`. `deploy.yml` on `main` calls `ci.yml` (which uploads the Pages artifact) and then deploys
`/dist` (`actions/deploy-pages`). `404.html` = `index.html` copy for non-hash fallback.

**Mapping collections (ADR-0071):** `src/models/mappingCollection.ts`, `src/data/mappingResolution.ts` (rows with the
controls they name; the only place that matches a control by label), `src/features/mappings/` (list, read page).
**Using them (ADR-0073):** `src/data/mappingRelations.ts` (controls of other standards per catalog control, shown on the
catalog page), `src/features/mappings/mappingCoverage.ts` (pure: SSP status → level per source control), shown by
`CoverageTab.tsx` and the dashboard's `StandardsTile.tsx`.

---

## 14. Open design uncertainties

1. ~~**Threat/risk dashboard field**~~ — **Resolved (ADR-0035, T-400):** `controls > props >
   name:"threats"` is live — 899/998 Grundschutz++ controls carry it, comma-separated threat IDs
   referencing `basethreats.csv` in the BSI namespace folder, exactly as anticipated. Loader
   mirrors the target-object-category namespace CSV loader (item 4 below).
2. **External viewer deep-linking** — documents since 2026-12-26; no address for a single control yet
   `[ADR-0008]`. Less pressing since TALOS has its own catalog page `[ADR-0047]`.
3. **Multi-version OSCAL conversion** — deferred; revisit if BSI/user files diverge from 1.2.3
   materially `[ADR-0007]`.
4. ~~**Assistant SSP-bootstrap input format**~~ — **Resolved (ADR-0026, T-301):** 3-file CSV asset
   list matching the golden `community-institute` shape; target-object-category hierarchy live-fetched from
   the BSI namespace CSV.

---

## 15. Traceability

Every section maps to ADRs (bracketed `decision_ids`) and to `todo.md` tickets; features are
tracked in `docs/feature_registry.yaml` with linked test IDs. Principal-engineer review of this
design + all ADRs is **T-017** (gate before implementation).
