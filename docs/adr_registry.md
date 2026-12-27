# ADR Registry

Canonical index of Architecture Decision Records for TALOS. ADRs are numbered continuously in
the order decisions were made.

| ADR | Title | Status | Decision IDs |
|-----|-------|--------|--------------|
| [ADR-0001](adr/ADR-0001-tdd-methodology.md) | Test-Driven Development Methodology | Approved | ADR-0001 |
| [ADR-0002](adr/ADR-0002-static-clientside-architecture.md) | Static Client-Side Architecture (React + Vite + TS, GitHub Pages) | Approved — toolchain versions updated by ADR-0049; amended by ADR-0096 | ADR-0002 |
| [ADR-0003](adr/ADR-0003-oscal-artifact-data-model.md) | Reusable OSCAL Artifact Data Model | Approved — validation section implemented by ADR-0040 | ADR-0003 |
| [ADR-0004](adr/ADR-0004-clientside-persistence.md) | Client-Side Persistence (IndexedDB + File I/O) | Approved — amended 2026-12-22 by the PO (notice when two tabs run different releases) | ADR-0004 |
| [ADR-0005](adr/ADR-0005-bsi-library-integration.md) | BSI Stand-der-Technik-Bibliothek Integration | Approved — amended by ADR-0039 (layout, manifest semantics, refresh policy, errors) and ADR-0043 (adopt once per document) | ADR-0005 |
| [ADR-0006](adr/ADR-0006-landing-page-navigation.md) | Landing Page & Feature Navigation Hub | Approved; amended by ADR-0081 | ADR-0006 |
| [ADR-0007](adr/ADR-0007-oscal-version-support.md) | OSCAL Version Support & Compatibility | Approved — amended 2026-11-16 by the product owner (authoring/export 1.2.3; 1.2.x imports silent; library loads use the same policy); schema validation/bundling implemented by ADR-0040 | ADR-0007 |
| [ADR-0008](adr/ADR-0008-external-catalog-viewer.md) | Catalog & Control Viewing via External SdT-Viewer | Approved — amended by ADR-0047 (TALOS has its own read-only catalog page; the viewer hand-off stays) and 2026-12-26 (the link opens the document) | ADR-0008 |
| [ADR-0009](adr/ADR-0009-oscal-markdown-rendering.md) | OSCAL Markdown Rendering Strategy | Approved | ADR-0009 |
| [ADR-0010](adr/ADR-0010-color-palette.md) | Color Palette (OSCAL layers) | Approved; amended by ADR-0080 (colours of the practices) | ADR-0010 |
| [ADR-0011](adr/ADR-0011-ui-symbol-conventions.md) | Symbols — the Icons and Signs TALOS Uses | Approved — rewritten 2026-12-23 as the one ADR about symbols | ADR-0011 |
| [ADR-0012](adr/ADR-0012-i18n.md) | Internationalization (de/en) | Approved — amended by ADR-0041 (language in the user settings); amended by ADR-0052 (no internal references in UI text), ADR-0074 (texts loaded per language), ADR-0083 (terms written once), ADR-0095 (messages with codes) | ADR-0012 |
| [ADR-0013](adr/ADR-0013-entity-search-widget.md) | Shared Entity-Search Widget | Approved | ADR-0013 |
| [ADR-0014](adr/ADR-0014-import-component-definition.md) | Import-Component-Definition Composition | Approved | ADR-0014 |
| [ADR-0015](adr/ADR-0015-back-matter-resources.md) | Back-Matter Resource Management & Embedded-File Limits | Approved | ADR-0015 |
| [ADR-0016](adr/ADR-0016-control-display-helper.md) | Reusable Control-Display Helper | Approved — amended 2026-12-12 by the PO (label rule: class-less OSCAL `label` first; `<ControlRef>` shows the label, id on hover) and 2026-12-19 (one rule for controls and groups, BSI-namespace labels); §2/§3 amended by ADR-0051 (full statements, param precedence); §4 amended 2026-12-24 (tooltip on demand) | ADR-0016 |
| [ADR-0017](adr/ADR-0017-authoring-scope-phase1.md) | Authoring Scope & Cross-Artifact Reference-Picking (Phase 1) | Approved | ADR-0017 |
| [ADR-0018](adr/ADR-0018-test-harness-scope.md) | Test-Harness Scope (Python contract & traceability checker) | Approved — amended by ADR-0040 (schema-snapshot check, invalid golden fixtures) | ADR-0018 |
| [ADR-0019](adr/ADR-0019-mandatory-creator-identity.md) | Mandatory Creator Identity (name + email), enforced at export | Approved — amended by ADR-0040 and by the PO on 2026-12-05/06 (a missing creator is a warning: listed, never non-compliant, never blocks an input or a download) | ADR-0019 |
| [ADR-0020](adr/ADR-0020-visual-theme-cretan-bronze.md) | Visual Theme — "Ancient Guardian" (Cretan Bronze Motif) | Approved — amended by ADR-0041 (theme in the user settings, not localStorage) | ADR-0020 |
| [ADR-0021](adr/ADR-0021-control-id-resolution.md) | Control-ID Resolution (Literal ID vs. Alt-Identifier UUID Reference) | Approved — amended 2026-12-12 by the PO (typeahead offers each control once, by its id) | ADR-0021 |
| [ADR-0022](adr/ADR-0022-markup-truncate-expand.md) | Markup Truncate-and-Expand Display Helper | Approved | ADR-0022 |
| [ADR-0023](adr/ADR-0023-ssp-component-import-staleness.md) | SSP Component Import, Staleness Tracking & Implementation-Status Convention | Approved — §1 amended 2026-12-05 by the PO (seeded `this-system` component, setting from ADR-0041); §2/§4 amended by ADR-0044 (namespaced provenance props, native `implementation-status`); amended by ADR-0063 | ADR-0023 |
| [ADR-0024](adr/ADR-0024-editor-ux-polish.md) | Editor UX Polish — Markup Editor, Datalist Focus Fix, Back-Matter Source Resolution, Control-ID Typeahead | Approved | ADR-0024 |
| [ADR-0025](adr/ADR-0025-universal-markup-editor-adoption.md) | Universal `<MarkupEditor>` Adoption for OSCAL `markup-multiline` Fields | Approved | ADR-0025 |
| [ADR-0026](adr/ADR-0026-ssp-bootstrap-methodology.md) | SSP Bootstrap Assistant — Asset Model, Target-Object-Category Hierarchy & Generation Methodology | Approved — amended by ADR-0042 (shipped example can be merged; uploads still replace) and on 2026-12-06 (Generate waits for the category hierarchy); `bootstrap-source` namespaced by ADR-0044; §1 and §7 superseded by ADR-0053 (baseline profiles, update/recreate re-runs); §2 amended by ADR-0056 (information types); §2a (several categories, ids used twice) added in v0.55.0 | ADR-0026 |
| [ADR-0027](adr/ADR-0027-bulk-artifact-selection.md) | Bulk Artifact Selection — Multi-Delete & Zip/CSV Bundle Download | Approved | ADR-0027 |
| [ADR-0028](adr/ADR-0028-detail-editor-visual-unification.md) | Detail/Editor Visual Unification — Full-Width Nested Boxes, SSP Control\|Implementation Table, By-Component Description Prefill | Approved — amended by ADR-0047 (SSP sections are tabs) | ADR-0028 |
| [ADR-0029](adr/ADR-0029-sidebar-navigation-branding.md) | Sidebar Navigation, Logo Branding, Configurable Hero Background | Approved — amended by ADR-0074 (WebP), 2026-12-22 (closed at the start in a narrow window); amended by ADR-0081; amended by ADR-0082 | ADR-0029 |
| [ADR-0030](adr/ADR-0030-expanded-markup-rendering.md) | Expanded OSCAL Markup Rendering — Full Metaschema Subset | Approved | ADR-0030 |
| [ADR-0031](adr/ADR-0031-asset-inventory-oscal-alignment.md) | Asset Inventory Data Structure — OSCAL Alignment & Inventory-Item Generation | Approved | ADR-0031 |
| [ADR-0032](adr/ADR-0032-profile-tailoring.md) | OSCAL Profile CRUD, Tailoring Model & the Profile Creation Assistant | Approved — §1/§5/§6 amended by ADR-0047 (merge groups and alters editable); §5 amended by ADR-0050 (modify applied at resolution); §3/§4 amended by ADR-0097 (filter by BSI attributes) | ADR-0032 |
| [ADR-0033](adr/ADR-0033-global-default-creator-settings.md) | Global Default Creator Identity & Settings Page | Approved — amended by ADR-0041 (stored in the versioned user settings) | ADR-0033 |
| [ADR-0034](adr/ADR-0034-management-dashboard-control-coverage.md) | Management Dashboard — Page Shell, Charting Dependency & Control Coverage Aggregation | Approved — amended by ADR-0044 (Control Coverage reads the native `implementation-status`); amended by ADR-0055 (removed and withdrawn controls are not counted); amended by ADR-0098 (what counts) | ADR-0034 |
| [ADR-0035](adr/ADR-0035-risk-coverage.md) | Risk Coverage — Per-SSP Threat/Control Aggregation & Threat Catalog Loader | Approved — amended by ADR-0055 (withdrawn controls ignored), ADR-0097 (one reader); §4a/§4b: table by threat, its SSPs; amended by ADR-0098 (Threats Addressed) | ADR-0035 |
| [ADR-0036](adr/ADR-0036-component-definition-assistant.md) | Component-Definition Creation Assistant (Single Component) | Approved — amended by ADR-0086 | ADR-0036 |
| [ADR-0037](adr/ADR-0037-ssp-groups-apply-to-propagation.md) | SSP Groups & "Apply to..." Change Propagation | Approved — amended by ADR-0044 (namespaced `groups` prop; Apply-to copies the native status with remarks) and 2026-12-12 by the PO (skip reasons are codes, localized, naming the control by its label); amended by ADR-0063; §5a (asks before it overwrites) added in v0.55.0 | ADR-0037 |
| [ADR-0038](adr/ADR-0038-profile-detail-control-filter.md) | Profile Detail Page Control Text Filter | Approved — amended by ADR-0097 (filter by BSI attributes) | ADR-0038 |
| [ADR-0039](adr/ADR-0039-bsi-upstream-live-main-resilience.md) | BSI Upstream — Follow Live `main`, Layout-Aware Index, Non-Silent Failures (PO Q1) | Approved; amended by ADR-0080 (practices in the index) | ADR-0039 |
| [ADR-0040](adr/ADR-0040-oscal-schema-validation-compliance-gate.md) | OSCAL Schema Validation, Draft Export and the Compliance Gate for Workflow Inputs (PO Q4, `$schema`) | Approved — amends ADR-0003, ADR-0007, ADR-0018, ADR-0019; amended 2026-12-05/06 by the PO (§1a TALOS rules: SSP import-profile = error, creator = warning; drafts never blocked, `-draft` suffix; `this-system`); §1a import-profile resolution refined by ADR-0054 | ADR-0040 |
| [ADR-0041](adr/ADR-0041-user-settings-module.md) | User Settings Module — Typed, Versioned, Validated, Downloadable (PO backlog #3b) | Approved — amends ADR-0012, ADR-0020, ADR-0033; amended by ADR-0081 | ADR-0041 |
| [ADR-0042](adr/ADR-0042-shipped-example-asset-workspace.md) | Shipped Example Asset Workspace — Bundled Community Institute Auckland Data, Replace/Merge Semantics (ticket #4) | Approved — amends ADR-0026 §2 (example can be merged, uploads still replace); amended by ADR-0063; amended by ADR-0081 | ADR-0042 |
| [ADR-0043](adr/ADR-0043-artifact-identity-and-versioning.md) | Artifact Identity and Versioning — One Entry per OSCAL Document (ticket #5) | Approved — amends ADR-0005 (adopt once per document) and the upload uuid-collision rule (ADR-0004, technical design §5); §3 amended by ADR-0055 (update preview, removed controls) | ADR-0043 |
| [ADR-0044](adr/ADR-0044-native-implementation-status-and-talos-namespace.md) | Native OSCAL Implementation Status and TALOS-Namespaced Props (ticket #6) | Approved — amends ADR-0023 §2/§4, ADR-0026, ADR-0034, ADR-0037 | ADR-0044 |
| [ADR-0045](adr/ADR-0045-document-language-and-keywords.md) | Document Language and Keywords — BSI Props Read in Any Namespace, Written in the TALOS Namespace | Approved — amends ADR-0039 (index fields), ADR-0040 (export normalization), ADR-0044 (two shared names) | ADR-0045 |
| [ADR-0046](adr/ADR-0046-document-ids-and-published-versions.md) | Document-ids Matched by Identifier, RFC 9562 TALOS Ids, "Newer Version Published" | Approved — amends ADR-0043 §1/§3/§5, ADR-0039/ADR-0045 (index fields); amended by ADR-0078 (identity line) | ADR-0046 |
| [ADR-0047](adr/ADR-0047-common-artifact-page-tabs.md) | Common Artifact Page with Tabs — Read Pages and Editors, Catalog Page, Profile Groups/Modify | Approved — amends ADR-0008, ADR-0028, ADR-0032; §6 amended by ADR-0050 (alters applied); amended by ADR-0078 (header); amended by ADR-0080 (Groups tab); amended by ADR-0084 (OSCAL explained) | ADR-0047 |
| [ADR-0048](adr/ADR-0048-ci-checks-pull-requests.md) | CI Checks on Pull Requests and Branches, Shared with the Deploy Gate | Approved — amends ADR-0002 (deploy reuses the CI gate); amended by ADR-0049 (Dependabot), ADR-0074 (size check) | ADR-0048 |
| [ADR-0049](adr/ADR-0049-toolchain-upgrade-dependency-hygiene.md) | Toolchain Upgrade (Vite 8, Vitest 5, React Router 7) and Dependency Hygiene | Approved — amends ADR-0002, ADR-0048; amended 2026-12-13 (React 19, ESLint 10 batch); amended by ADR-0096 (data router) | ADR-0049 |
| [ADR-0050](adr/ADR-0050-apply-profile-modify-at-resolution.md) | Apply a Profile's Modify (Alters and Set-Parameters) at Resolution | Approved — amends ADR-0032 §5, ADR-0047 §6; §2 amended by ADR-0051 (constraints, guidelines) | ADR-0050 |
| [ADR-0051](adr/ADR-0051-parameter-rendering.md) | Parameter Rendering — Full Statements, Value Precedence, Choices, Nested Params, Constraints | Approved — amends ADR-0016 §2/§3, ADR-0050 §2 | ADR-0051 |
| [ADR-0052](adr/ADR-0052-no-internal-references-in-ui.md) | No Decision Records or Other Internal References in User-Facing Text | Approved — implemented with ADR-0083; amends ADR-0012 | ADR-0052 |
| [ADR-0053](adr/ADR-0053-bootstrap-baseline-and-safe-reruns.md) | Bootstrap Baseline Profiles and Safe Re-runs | Approved — supersedes ADR-0026 §1, §7; amends ADR-0044 §2; §6 superseded by ADR-0054; §3a (keeps what was typed) added in v0.55.0 | ADR-0053 |
| [ADR-0054](adr/ADR-0054-portable-references.md) | Portable Cross-Artifact References (shared resolver, Resolve dialog, portable export) | Superseded by ADR-0067 (except §6) | ADR-0054 |
| [ADR-0055](adr/ADR-0055-catalog-updates-and-removed-controls.md) | Catalog Updates — Preview, and Controls That Are No Longer a Requirement (ticket #10a) | Approved — amends ADR-0043 §3, ADR-0034, ADR-0035, ADR-0011 | ADR-0055 |
| [ADR-0056](adr/ADR-0056-bootstrap-information-types.md) | Information Types of Bootstrapped SSPs — Own, by Location, Default; ISMS Gets All | Approved — amends ADR-0026 §2 | ADR-0056 |
| [ADR-0057](adr/ADR-0057-assessment-plans.md) | Assessment Plans — One per SSP, Tagged Runs, Objectives by Precedence, Generated Objectives | Approved — amends ADR-0040 §6 (G9, AP schema), ADR-0044 (two props), ADR-0053 (generated objectives in bootstrap profiles); amended by ADR-0063 | ADR-0057 |
| [ADR-0058](adr/ADR-0058-assessment-results.md) | Assessment Results — One per Plan, Outcome per Control as Observation and Finding | Approved — amends ADR-0040 §6 (G10, AR schema), ADR-0044 (one prop); §2a/§2b (method used, own work) added in v0.58.0 | ADR-0058 |
| [ADR-0059](adr/ADR-0059-poam.md) | POA&M — One per Results Document, Items in Order of Work, Owner as Responsible Role | Approved — amends ADR-0040 §6 (G11, POA&M schema) | ADR-0059 |
| [ADR-0060](adr/ADR-0060-dashboard-assessment-state.md) | Dashboard Assessment State — Latest Finding per Control, Current for N Months | Approved — amends ADR-0034 (third tile), ADR-0041 (settings section); amended by ADR-0079 (not applicable left out); §3 (which finding is the latest) added in v0.55.0 | ADR-0060 |
| [ADR-0061](adr/ADR-0061-bsi-rules-on-import.md) | BSI's Own Rules for OSCAL Files, Checked on Import (ticket #10b) | Approved — amends ADR-0039, ADR-0047 | ADR-0061 |
| [ADR-0062](adr/ADR-0062-document-versions-and-what-talos-writes.md) | Document Versions and What TALOS Writes — Root UUID, Document-id, Timestamps, Group Labels (ticket #10c) | Approved — amends ADR-0043 §3/§5, ADR-0046 §2, ADR-0047 §6, ADR-0054 §4, ADR-0058, ADR-0059 | ADR-0062 |
| [ADR-0063](adr/ADR-0063-example-documents-and-component-source.md) | Example SSPs and Assessments, and a Portable Component Source | Approved — amends ADR-0023 §2, ADR-0037, ADR-0042, ADR-0057 §6; amended by ADR-0078 (missing catalogs on the SSP page); amended by ADR-0081; amended 2026-12-26 (titles) | ADR-0063 |
| [ADR-0064](adr/ADR-0064-reference-resolution-order-and-picker.md) | Reference Resolution — Order, Picker and Open References Everywhere | Superseded by ADR-0067 | ADR-0064 |
| [ADR-0065](adr/ADR-0065-library-search-filters-ranking.md) | BSI Library — Search, Filters and Ranking | Approved — amends ADR-0005, ADR-0039 §2, ADR-0010, ADR-0045; §1 amended 2026-12-26 (mappings preselected) | ADR-0065 |
| [ADR-0066](adr/ADR-0066-oscal-expert-option.md) | OSCAL Expert Option | Approved — amends ADR-0040 §5, ADR-0041, ADR-0061 §5; amended by ADR-0081, ADR-0084 | ADR-0066 |
| [ADR-0067](adr/ADR-0067-reference-requirements-and-resolution.md) | References Between Documents — Requirements and Resolution | Approved — supersedes ADR-0054 (except §6), ADR-0064; amends ADR-0040 §1a | ADR-0067 |
| [ADR-0068](adr/ADR-0068-assessment-information.md) | Assessment Information — One Editor for Plans and Profiles, Own Objectives, Tasks and Terms | Approved — amends ADR-0057 §2/§4, ADR-0047 §6 | ADR-0068 |
| [ADR-0069](adr/ADR-0069-bsi-scope-and-review-status.md) | Scope and Review Status of a Document (ticket #10d) | Approved | ADR-0069 |
| [ADR-0070](adr/ADR-0070-bsi-taxonomy.md) | BSI's Taxonomy on Catalogs and Groups (ticket #10d) | Approved — amends ADR-0039, ADR-0047 §5 | ADR-0070 |
| [ADR-0071](adr/ADR-0071-mapping-collections.md) | Mapping Collections — Read-Only (ticket #12) | Approved — amends ADR-0004, ADR-0039 §2, ADR-0067 §3; amended by ADR-0075 | ADR-0071 |
| [ADR-0072](adr/ADR-0072-version-strategies.md) | BSI's Version Strategies — Timestamp, Autosemver, Manual | Approved — amends ADR-0041, ADR-0062 §2, ADR-0063 §3 | ADR-0072 |
| [ADR-0073](adr/ADR-0073-using-mapping-collections.md) | Using Mapping Collections — Related Controls, Compliance with Other Standards (ticket #15) | Approved — amends ADR-0034, ADR-0071; amended by ADR-0075; amended by ADR-0098 | ADR-0073 |
| [ADR-0074](adr/ADR-0074-size-budget.md) | Size Budget of the First Load | Approved — amends ADR-0012, ADR-0029, ADR-0048 | ADR-0074 |
| [ADR-0075](adr/ADR-0075-starchart.md) | Starchart — Catalogs, Profiles and Mappings as a Night Sky | Approved — amends ADR-0071, ADR-0073; amended by ADR-0080 (entry points, colours of clusters) | ADR-0075 |
| [ADR-0076](adr/ADR-0076-dashboard-ring.md) | The Guardian's Watch — a Ring of All SSPs on Top of the Dashboard | Approved — amends ADR-0034, ADR-0060; amended by ADR-0081, ADR-0096 | ADR-0076 |
| [ADR-0077](adr/ADR-0077-one-list-design.md) | One Design for All Document Lists | Approved — amends ADR-0010, ADR-0027; amended by ADR-0079 (filter by SSP) | ADR-0077 |
| [ADR-0078](adr/ADR-0078-ssp-page-state-first.md) | SSP Page — the State First | Approved — amends ADR-0011, ADR-0046, ADR-0047, ADR-0063; amended by ADR-0079 (links to the filtered lists), ADR-0097 (filter by BSI's attributes) | ADR-0078 |
| [ADR-0079](adr/ADR-0079-one-count-ssp-filter-stackable-tables.md) | One Count of Applicable Controls, Lists of One SSP, Tables That Fit a Phone | Approved — amends ADR-0060, ADR-0077, ADR-0078; §5 dashboard tables (v0.54.0) | ADR-0079 |
| [ADR-0080](adr/ADR-0080-catalog-star-clusters-practices.md) | Star Clusters on the Catalog Page, and the Colours of BSI's Practices | Approved — amends ADR-0010, ADR-0039, ADR-0047, ADR-0075 | ADR-0080 |
| [ADR-0081](adr/ADR-0081-homepage-workflow-and-environment.md) | The Homepage — the Workflow, the State, and an Environment That Loads as a Whole | Approved — amends ADR-0006, ADR-0029, ADR-0041, ADR-0063, ADR-0066, ADR-0076; amended by ADR-0082, ADR-0083, ADR-0084; amended 2026-12-26 (order of step 2) | ADR-0081 |
| [ADR-0082](adr/ADR-0082-icons-forms-sidebar.md) | One Icon Set, One Form Field, and a Sidebar That Makes Room | Approved — amends ADR-0011, ADR-0029, ADR-0081 | ADR-0082 |
| [ADR-0083](adr/ADR-0083-one-word-for-one-thing.md) | One Word for One Thing — Terms Written Once | Approved — amends ADR-0012, ADR-0052, ADR-0081 | ADR-0083 |
| [ADR-0084](adr/ADR-0084-oscal-explained-where-one-works.md) | OSCAL Explained Where One Works | Approved — amends ADR-0047, ADR-0066, ADR-0081 | ADR-0084 |
| [ADR-0085](adr/ADR-0085-plain-language.md) | Plain Language — the Rules of the KERN UX Standard | Approved — amends ADR-0012, ADR-0083 | ADR-0085 |
| [ADR-0086](adr/ADR-0086-required-fields-in-assistants.md) | Required and Optional Fields in the Assistants for Profiles and Component-Definitions | Approved — amends ADR-0019, ADR-0032, ADR-0036, ADR-0069 | ADR-0086 |
| [ADR-0087](adr/ADR-0087-bootstrap-ssp-groups.md) | SSP Groups Made by the Bootstrap Assistant | Approved — amends ADR-0037, ADR-0053, ADR-0063 | ADR-0087 |
| [ADR-0088](adr/ADR-0088-bsi-data-model.md) | BSI's Data Model — the Missing Scope Fields, Unique Ids, Released OSCAL Versions | Approved — amends ADR-0007, ADR-0040, ADR-0069 | ADR-0088 |
| [ADR-0089](adr/ADR-0089-capabilities-and-all-alters.md) | Capabilities Are Edited, and Every OSCAL Alter | Approved — amends ADR-0047 | ADR-0089 |
| [ADR-0090](adr/ADR-0090-browser-notifications.md) | Browser Notifications — a New Release and Overdue POA&M Items | Approved — amends ADR-0004, ADR-0041 | ADR-0090 |
| [ADR-0091](adr/ADR-0091-architecture-view.md) | The Architecture View — the Organization as a Drawing | Approved — amends ADR-0011, ADR-0026, ADR-0031, ADR-0042, ADR-0081 | ADR-0091 |
| [ADR-0092](adr/ADR-0092-automation.md) | Automation — AI Clients and Assessment Tools through a Local Companion | Approved — amends ADR-0002, ADR-0004, ADR-0011, ADR-0041, ADR-0048, ADR-0072 | ADR-0092 |
| [ADR-0093](adr/ADR-0093-faq.md) | Frequently Asked Questions, and Hints where They Come Up | Approved — amends ADR-0011, ADR-0013, ADR-0074 | ADR-0093 |
| [ADR-0094](adr/ADR-0094-keep-data.md) | Asking the Browser to Keep the Workspace | Approved — amends ADR-0004 | ADR-0094 |
| [ADR-0095](adr/ADR-0095-messages-with-codes.md) | Messages Have Codes, the Language Files Have the Words | Approved — amends ADR-0012, ADR-0026, ADR-0053, ADR-0056 | ADR-0095 |
| [ADR-0096](adr/ADR-0096-leaving-a-page.md) | Leaving a Page — Unsaved Input and the Keyboard Focus | Approved — amends ADR-0002, ADR-0049, ADR-0076 | ADR-0096 |
| [ADR-0097](adr/ADR-0097-filter-by-bsi-attributes.md) | Tailoring by BSI's Attributes | Approved — amends ADR-0032, ADR-0035, ADR-0038, ADR-0078; §10–§12 (read pages, prerequisites, long lists) added in v0.53.0, §10a/§13 (SSP, excluded controls) in v0.54.0 | ADR-0097 |
| [ADR-0098](adr/ADR-0098-figures-one-can-rely-on.md) | Figures One Can Rely On — What a System Has to Meet | Approved — amends ADR-0034, ADR-0035, ADR-0073, ADR-0076, ADR-0079 | ADR-0098 |
| [ADR-0099](adr/ADR-0099-responsibilities.md) | Responsibilities — One Field, Assigned by Practice or Family | Approved — amends ADR-0026, ADR-0053, ADR-0058, ADR-0059, ADR-0063, ADR-0068 | ADR-0099 |
| [ADR-0100](adr/ADR-0100-people-and-their-answers.md) | People — Telling Them Their Responsibilities, and Their Answers as Proposals | Approved — amends ADR-0004, ADR-0081, ADR-0092 | ADR-0100 |
| [ADR-0101](adr/ADR-0101-actions-and-accepted-risks.md) | Actions Follow the Audits, and Risks Are Accepted for a Time | Approved — amends ADR-0059, ADR-0060, ADR-0092 | ADR-0101 |
| [ADR-0102](adr/ADR-0102-answer-once.md) | Answer Once, and Check What the Bootstrap Leaves Out | Approved — amends ADR-0026, ADR-0028, ADR-0037 | ADR-0102 |
| [ADR-0103](adr/ADR-0103-risks-of-unmet-requirements.md) | Risks of Unmet Requirements — Classified, Analysed, and Approved by the Management | Approved — amends ADR-0063, ADR-0099, ADR-0101 | ADR-0103 |
| [ADR-0104](adr/ADR-0104-automated-audits.md) | Automated Audits — an AI Client Works through an Assessment Plan | Approved — amends ADR-0058, ADR-0092 | ADR-0104 |
| [ADR-0105](adr/ADR-0105-local-models.md) | Language Models on This Computer | Approved — amends ADR-0092, ADR-0104 | ADR-0105 |
| [ADR-0106](adr/ADR-0106-less-scrolling.md) | Less Scrolling — Actions at the Top, Lists One Can Search, Results in a Dialog | Approved — amends ADR-0022, ADR-0037, ADR-0042, ADR-0047, ADR-0053, ADR-0078, ADR-0081, ADR-0092 | ADR-0106 |
| [ADR-0107](adr/ADR-0107-suggested-roles.md) | Suggested Roles for BSI's Practices | Approved — amends ADR-0063, ADR-0099 | ADR-0107 |
| [ADR-0108](adr/ADR-0108-categories-that-do-not-apply.md) | Categories That Do Not Apply, and Information as a Target Object | Approved — amends ADR-0044, ADR-0053, ADR-0056, ADR-0102 | ADR-0108 |
| [ADR-0109](adr/ADR-0109-excel-round-trip.md) | The Implementation as an Excel File, and Back | Approved — amends ADR-0092, ADR-0100 | ADR-0109 |
| [ADR-0110](adr/ADR-0110-processes-and-protection-need.md) | Business Processes and Protection Need, Passed on to Assets | Approved — amends ADR-0004, ADR-0026, ADR-0081, ADR-0098 | ADR-0110 |
| [ADR-0111](adr/ADR-0111-links-to-documents-and-two-steps.md) | Back-Matter Leads to Documents, and the Bootstrap Assistant in Two Steps | Approved — amends ADR-0026, ADR-0047, ADR-0099 | ADR-0111 |
| [ADR-0112](adr/ADR-0112-libraries-of-other-publishers.md) | The Library Has Documents of Other Publishers | Approved — amends ADR-0005, ADR-0007, ADR-0008, ADR-0039, ADR-0043, ADR-0061, ADR-0065 | ADR-0112 |
| [ADR-0113](adr/ADR-0113-panel-beside-the-page.md) | A Panel Beside the Page | Approved — amends ADR-0029, ADR-0041, ADR-0106 | ADR-0113 |
| [ADR-0114](adr/ADR-0114-risk-register.md) | A Risk Register, with the Method of the Institution | Approved — amends ADR-0090, ADR-0101, ADR-0103, ADR-0110 | ADR-0114 |
| [ADR-0115](adr/ADR-0115-dashboard-in-tabs.md) | The Management Dashboard in Tabs, with the Risks | Approved — amends ADR-0034, ADR-0035, ADR-0060, ADR-0063, ADR-0073, ADR-0076, ADR-0114 | ADR-0115 |
| [ADR-0116](adr/ADR-0116-chat-beside-the-documents.md) | Asking a Model Beside the Documents | Approved — amends ADR-0092, ADR-0105, ADR-0113 | ADR-0116 |

## Notes

- New ADRs take the next free number in sequence.
- Every ADR with runtime behavior must have ≥1 linked test (ADR-0001).
