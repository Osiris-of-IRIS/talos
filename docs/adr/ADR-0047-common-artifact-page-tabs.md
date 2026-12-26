# ADR-0047: Common Artifact Page with Tabs (Read Pages and Editors)

- **Status:** Approved
  — amended by ADR-0106 (actions at the top right, also "Save"; width)
  — amended by ADR-0111 (back-matter leads to documents of the workspace)
  — amended by ADR-0089 (capabilities and all alters edited)
- **Date:** 2026-12-13
- **Deciders:** Product owner (backlog "common artifact page with tabbed layout"; answers of
  2026-12-13 to Q1–Q8), engineering (everything marked as such)
- **Decided by:** product owner (scope, tab sets, profile tab semantics, default tab, empty tabs,
  catalog viewing), engineering (component layout, mounting, keyboard, styling details)
- **Amends:** ADR-0008 (TALOS now has its own read-only catalog page), ADR-0032 §1/§5/§6
  (`merge` structures and `modify.alters` become editable), ADR-0028 (sections of a detail page
  become tabs instead of collapsible boxes)
- **Amended by:** ADR-0078 (UUID, OSCAL version and origin moved from the header to the Metadata tab; an SSP shows its state above the tabs), ADR-0080 (star clusters on the Groups tab), ADR-0084 (what a document and its tabs are in OSCAL)
- **Decision IDs:** ADR-0047 (references ADR-0008, ADR-0010, ADR-0011, ADR-0012, ADR-0020,
  ADR-0028, ADR-0032, ADR-0038)

## Context

Every OSCAL document starts with `metadata` and ends with `back-matter`; the part in between is
type-specific. The profile, component-definition and SSP detail pages each loaded their record,
rendered the same header and laid out their sections their own way; none showed the full metadata or
the back-matter. Catalogs had no page at all (ADR-0008). The editors were one long form.

## Decision

### 1. One page shell for every artifact (PO)
`<ArtifactPage>` (`src/features/shared/artifactPage/`) renders the shared header (back link, title,
uuid/version line, edit link, download, compliance badge, language note, published-version note)
and a tab bar. The **first tab is always Metadata, the last always Back-Matter**; each type supplies
the tabs between. Editors use the same tab bar (`<ArtifactTabs>`) with the save button and
compliance panel below it, visible on every tab. Catalogs get a read page only (no editor, Q1).

| Type | Tabs |
|---|---|
| Catalog | Metadata · Groups · Controls · Back-Matter |
| Profile | Metadata · Imports · Groups · Modify · Back-Matter |
| Component-definition | Metadata · Imports · Components · Capabilities · Back-Matter |
| SSP | Metadata · Import profile · System characteristics · System implementation · Control implementation · Back-Matter |

Tabs that hold a list show its length in the label. Empty tabs are always shown, with an empty-state
note (Q6). *(counts: engineering)*

### 2. Default tab and deep links (PO, Q5)
A page opens on **Metadata**. The open tab is the `tab` search parameter (`#/profiles/<uuid>?tab=modify`),
so a link can open any tab and the back button returns to the previous one. The default tab writes no
parameter. An unknown value opens Metadata and logs a warning (`decision_ids: ["ADR-0047"]`).
Tab ids are lower-case words (`imports`, `modify`, …); the Groups tab's id is `grouping`, because
`groups` is a TALOS prop name and the TEST-NS-01 source guard rejects that literal. *(engineering)*

### 3. Mounting and accessibility *(engineering)*
A tab panel is mounted the first time it is opened and then kept (hidden), so unopened tabs of a
large catalog cost nothing and an editor keeps typed-but-buffered input when the user switches tabs.
`<Tabs>` (`src/shared/Tabs.tsx`, generic) follows the WAI-ARIA tabs pattern: `tablist`/`tab`/`tabpanel`
roles, `aria-selected`, `aria-controls`, roving `tabIndex`, ←/→/Home/End move and activate.

### 4. Shared read views
`<MetadataView>` shows every metadata field TALOS models (title, dates, version, OSCAL version,
document-ids, language and keywords, props, links, roles, parties, responsible parties, revisions,
remarks); `<BackMatterView>` every resource (title, description, document-ids, rlinks, base64 file
name/type/size, citation, remarks). rlinks are neutral underlined links opening in a new tab
(ADR-0010). Editors keep `<MetadataEditor>` / `<BackMatterEditor>`.

### 5. Catalog read page (PO, Q2, Q3) — amends ADR-0008
`#/catalogs/:uuid`: **Groups** is the group tree (collapsed; each group lists its controls,
control enhancements nested); **Controls** is a flat list of every control (top-level, grouped,
enhancements) with the ADR-0038 text filter. The "View in Stand-der-Technik-Viewer" hand-off stays
in the header. Read-only: catalogs are still not edited in TALOS.

### 6. Profile tabs (PO, Q4) — amends ADR-0032
- **Imports:** import catalogs or profiles, all controls or individual ones, with excludes (the
  existing import editor).
- **Groups:** the merge strategy — structure `as-is` / `flat` / `custom` (OSCAL choice: exactly
  one). No combine method: the NIST 1.2.3 schema allows only an empty `combine` object, so a method
  would make the profile non-compliant; an imported `combine` is kept and shown read-only.
  *(engineering, found against the vendored schema)* For `custom`, define groups (id, title,
  nested sub-groups) and put controls of the resolved set into them (`insert-controls` with
  `include-controls`). Switching away from `custom` drops the groups after a confirmation.
  New profiles still default to `as-is` (ADR-0032 §6).
- **Modify:** the resolved control set (the import selection, ADR-0032 §5) with a text filter; per
  control its params with the value set by the profile (`set-parameters`), and its alters. The editor
  sets param values (choices offered from the catalog's `select`) and edits alters: *remove* by
  `by-id`, `by-name` or `by-class`; *add* a part (name, optional title, prose) at `starting`/`ending`
  of the control, or `before`/`after` a part `by-id`. Set-parameters and alters whose control or
  param is not in the resolved set are listed separately and kept. *(alters subset: engineering)*
- ~~Alters are shown, not applied~~ — **amended by ADR-0050:** resolution applies alters and
  set-parameters; the Modify tab shows the tailored control. All mutations go through pure helpers in `src/models/profileTailoring.ts`.

### 7. Type-specific placement *(engineering)*
SSP group membership (ADR-0037) sits on the SSP Metadata tab; inventory items on System
implementation; component-definition capabilities are read-only in the editor too (no capability
editor yet).

### 8. Styling *(engineering)*
The tab bar uses tokens only (ADR-0010 tiers): the selected tab is underlined in the artifact's
domain color (`--color-catalog`, `--color-profile`, `--color-impl`), hover/focus uses the bronze
chrome (ADR-0020), symbols per ADR-0011. All labels come from the de/en files (ADR-0012).

### 9. Tabs on a phone (PO, 2026-12-23)
In a window of at most 720 px the tabs are one row that can be swiped; the six tabs of an SSP took five lines. The open tab is
always brought into view, also from a link, and the row fades on the side where there is more. *(engineering)* Only the row moves,
never the page (`useTabStrip`). A finger gets no scrollbar, a mouse does. Wider windows keep wrapping: nothing is hidden there.

## Consequences

**Positive:** one layout and one loading path for every artifact; metadata and back-matter are
visible everywhere; catalogs can be read without leaving TALOS; profile merge groups and alters are
editable instead of passthrough-only.
**Negative:** content that was on one page is now one click away (existing tests click a tab first,
PO Q7); alters are not applied to displayed text yet; the alters editor covers a subset of OSCAL
(no `by-item-name`/`by-ns` removes, no params/props/links in adds) — other alters are preserved
and listed read-only; the external viewer and TALOS's page now overlap for catalogs.

## Tests
TEST-TABS-01 (`tests/shared/Tabs.test.tsx`), TEST-ARTPAGE-01 (`tests/features/artifactPage.test.tsx`),
TEST-CATDETAIL-01 (`tests/features/catalogDetail.test.tsx`), TEST-TAILOR-01
(`tests/models/profileTailoring.test.ts`), TEST-TAILOR-02 (`tests/features/profileTailoringTabs.test.tsx`),
TEST-TABS-E2E-01 (`tests/e2e/artifactTabs.spec.ts`).
