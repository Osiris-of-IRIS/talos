# ADR-0044: Native OSCAL Implementation Status and TALOS-Namespaced Props (ticket #6)

- **Status:** Approved
- **Date:** 2026-12-07
- **Deciders:** Product owner (2026-11-16: native OSCAL `implementation-status`, TALOS namespace for
  TALOS props, no old form; 2026-11-18: namespace URI; 2026-12-07: keep the prop names (Q1), support
  status remarks in the editor (Q2), no warning for old-form data (Q3), metaschema constraint
  checking stays a separate ticket (Q4), no stored data to migrate), engineering (everything below
  marked as an engineering choice)
- **Decided by:** product owner (§1–§3 scope, §4 remarks, §5), engineering (helper module, source
  guard, clearing semantics, propagation of remarks)
- **Amends:** ADR-0023 §2 (provenance props are namespaced) and §4 (status is the native field, not a
  prop); ADR-0026 (`bootstrap-source` is namespaced); ADR-0034 (Control Coverage reads the native
  field); ADR-0037 (`groups` is namespaced; "Apply to…" copies the native status with its remarks)
- **Decision IDs:** ADR-0044 (references ADR-0023, ADR-0026, ADR-0034, ADR-0037, ADR-0040)

> **Amended by ADR-0053 (2026-12-13):** `bootstrap-source` is also written on the `metadata.props`
> of profiles the SSP bootstrap generates (correlation key `category:<uuid>` / `isms`).

> **Amended by ADR-0045 (2026-12-12):** `language` and `keywords` metadata props are read in any
> namespace and written in the TALOS namespace — not strict TALOS props.

## Context

ADR-0023 §4 stored a by-component's implementation status as a prop
`{name: "implementation-status", value}`, and ADR-0023 §2, ADR-0026 and ADR-0037 added further props
TALOS invented (`source-component-definition-uuid`, `source-component-uuid`, `source-snapshot`,
`bootstrap-source`, `groups`) — all without `ns`. Two problems:

1. OSCAL 1.2.3 already has a field for the status: `by-component.implementation-status`
   (`{state, remarks?}`, `state` required, the same five values TALOS uses, `allow-other`). It is
   the only place the SSP schema defines it. Other tools read that field, not a TALOS prop.
2. A prop without `ns` is in the NIST namespace, where the metaschema constrains prop names per
   element (`allow-other="no"` in many places). TALOS's own props are NIST-namespace props NIST never
   defined, so a metaschema-aware validator rejects them (backlog "OSCAL metaschema constraints").

## Decision

### 1. Status is the native field

`ByComponent.implementationStatus?: { state; remarks? }` (wire: `implementation-status`). The
getter/setters live in `src/features/ssps/componentImport.ts`:
`getImplementationStatus` (state), `getImplementationStatusRemarks`, `setImplementationStatus(bc,
state | undefined)`, `setImplementationStatusRemarks(bc, remarks)`.

- Changing the state keeps existing remarks. *(engineering)*
- Choosing no state removes the whole field, remarks included — OSCAL requires `state`. *(engineering)*
- Blank remarks are removed; remarks without a state are not stored (the UI disables the field until
  a state is chosen). *(engineering)*
- The editor's status select can now be cleared (before: picking the placeholder did nothing).
  *(engineering, Boy Scout)*

### 2. TALOS props carry the TALOS namespace

`ns = "https://osiris-of-iris.github.io/talos/ns"` on every TALOS prop; names are unchanged (PO Q1).
The props: `source-component-definition-uuid`, `source-component-uuid`, `source-snapshot` (SSP
system component), `bootstrap-source` (`system-characteristics`), `groups` (SSP `metadata`).

Not TALOS props, unchanged: NIST-defined inventory-item props (`asset-id`, `asset-type`,
`ipv4-address`, …) and BSI's props (`tags`, `sec_level`, `threats`, `target_object_categories`).

### 3. One helper module, strict readers *(engineering)*

`src/models/talosProps.ts` holds `TALOS_NS`, `TALOS_PROP` (the names) and `isTalosProp`,
`getTalosProp`, `withTalosProp`, `withoutTalosProp`. Readers accept a prop only with both the name
and the TALOS `ns`; a same-named prop without `ns` or in another namespace belongs to someone else —
it is ignored and kept untouched when TALOS writes its own. A source guard (TEST-NS-01) fails when
any file under `src/` other than `talosProps.ts` spells out a TALOS prop name or the old
`implementation-status` prop as a string literal.

### 4. Remarks in the UI (PO Q2)

The SSP editor shows a "Status remarks" markup field under each by-component's status select
(`bc-status-remarks`, disabled until a state is chosen); the detail page shows the remarks under the
by-component. "Apply to…" copies the whole status — state **and** remarks — like the description.
*(engineering: remarks are part of the status the user chose to propagate)*

### 5. No old form (PO 2026-11-16, 2026-12-07)

No migration (there is no stored data) and no import warning (Q3): an `implementation-status` prop or
an un-namespaced TALOS prop in an uploaded file is simply not read — the status counts as
unspecified, the component as not imported, the SSP as not bootstrap-generated / in no group.

## Consequences

**Positive:** status round-trips with other OSCAL tools; TALOS props no longer collide with the
NIST namespace, which unblocks metaschema constraint checking (backlog, separate ticket per PO Q4);
one module owns every TALOS prop name, guarded by a test.

**Negative:** SSPs written by earlier TALOS builds (old form) lose their status, provenance, bootstrap
correlation and group membership when uploaded — accepted (PO: no such data exists). Remarks without
a state cannot be kept, and clearing the state drops the remarks.

## Observability

No new log events: the changes are pure data-shape changes inside existing operations, whose log
events (save, propagation, bootstrap apply) are unchanged.

## References

Implementation: `src/models/talosProps.ts`, `src/models/ssp.ts`,
`src/features/ssps/{componentImport,propagateChange,SspControlImplementationEditor,SspDetailPage,
SspEditorPage}.ts(x)`, `src/features/bootstrap/bootstrapProvenance.ts`,
`src/data/sspGroupMembership.ts`, `src/shared/MarkupEditor.tsx` (`disabled`). Tests: TEST-NS-01
(`tests/models/talosProps.test.ts`), TEST-NS-02 (`tests/features/nativeImplementationStatus.test.ts`),
plus updated TEST-SSP-01, TEST-SSP-03, TEST-SSP-IMPORT-01, TEST-SGRP-02, TEST-DASH-02, TEST-THISSYS-01.
