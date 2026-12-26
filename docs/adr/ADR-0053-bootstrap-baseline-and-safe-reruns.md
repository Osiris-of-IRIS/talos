# ADR-0053: Bootstrap Baseline Profiles and Safe Re-runs (ticket #7)

- **Status:** Approved — §3a added 2026-12-24
  — amended by ADR-0108 (SSP for information; "recreate" keeps decisions about categories)
  — amended by ADR-0106 (the result of a run is a dialog)
  — amended by ADR-0099 (responsibilities)
  — amended by ADR-0087 (§3: SSP groups on a re-run)
- **Date:** 2026-12-13
- **Deciders:** Product owner (2026-11-16: Q6 baseline, Q7 re-run question; 2026-12-13: Q1–Q6 below,
  "all as recommended"), engineering (everything marked as an engineering choice)
- **Decided by:** product owner (§1–§4, §5 empty sets, §6 Single System), engineering (marked)
- **Supersedes:** ADR-0026 §1 (catalog-only baseline for NIST/BSI-style) and §7 (re-run overwrites
  control-implementation)
- **Amends:** ADR-0044 §2 (`bootstrap-source` is also written on generated profiles)
- **Decision IDs:** ADR-0053 (references ADR-0026, ADR-0032, ADR-0040, ADR-0043, ADR-0044, ADR-0052)

## Context

Before this decision, the SSP Bootstrap Assistant had two gaps:

1. **No baseline.** NIST- and BSI-style generated SSPs from a catalog and left `import-profile`
   empty, so every generated SSP failed the TALOS import-profile rule (ADR-0040 §1a) and named no
   baseline that other tools could follow.
2. **Re-runs erased work.** A re-run replaced the whole `control-implementation`, losing every
   status, remark and parameter value entered since, without asking.

## Decision

### 1. BSI-style generates its own baseline profiles (PO Q6 2026-11-16; Q1, Q2 2026-12-13)
One profile per target-object category **in use** (shared by every asset of that category) plus one
for the ISMS. Each selects, from the chosen catalog, exactly the controls its SSPs get (the category
and its ancestors; for the ISMS, controls without a category) via `include-controls` /
`with-ids`; the catalog is referenced through a back-matter resource (document-id = catalog uuid,
ADR-0032 §2). Title: `<catalog title> — <category title>` (`— ISMS`). Default creator applied
(ADR-0033).

Generated profiles carry the TALOS `bootstrap-source` prop on `metadata.props` (`category:<uuid>` or
`isms`). A re-run finds them by it and replaces only the first import's selection and catalog
reference and sets `last-modified`. Title, exclusions, `modify`, `merge` and any further imports
are the user's tailoring and are kept. *(engineering: "selection" = first import's inclusion)*

### 2. NIST-style picks a workspace profile (PO Q6 2026-11-16)
The catalog picker becomes a profile picker (compliance-gated, ADR-0040 G8). Each system asset's SSP
gets every control the profile resolves to (`resolveProfileControlIds`, ADR-0032 §7). With no
profile in the workspace the page links to Profiles and suggests BSI-style.

### 3. A re-run asks first: update or recreate (PO Q7 2026-11-16; Q3, Q4 2026-12-13)
If any planned SSP already exists (same correlation key), a dialog shows how many and offers:

- **Update existing** (default, `mergeControlImplementation`): merge by control-id. A stored
  requirement for a baseline control is kept unchanged (uuid, by-components with
  `implementation-status`, remarks, set-parameters …); new baseline controls are added in baseline
  order; a requirement whose control left the baseline is **removed if untouched**, **kept** (after
  the baseline controls, counted in the result) if it has hand-entered content. "Hand-entered" =
  anything beyond uuid + control-id, which is all the generator writes. A non-blank stored
  control-implementation description and its set-parameters are kept. *(engineering: duplicates per
  control-id — the first matches, others follow the orphan rule)*
- **Recreate from scratch:** content is reset to a freshly generated SSP **in place**: uuid,
  `metadata` (document-ids, creator, parties, version) and system ids stay, so references to the SSP
  keep resolving; control-implementation, components (re-seeded `this-system` per setting),
  inventory-items and back-matter are new.
- **Cancel:** nothing is written.

Both modes regenerate `system-characteristics` and inventory-items as before (ADR-0026, ADR-0031),
set `import-profile` and update `last-modified`. An inventory item keeps its uuid when its `asset-id` is the same
(amended 2026-12-22, PO): assessment plans name items by uuid (ADR-0068 §3), and a new one broke them. Generated profiles (§1) are updated the same way in
both modes.

### 3a. "Update" keeps what was typed about the system (added 2026-12-24, v0.55.0, PO)

It emptied the scope and reset the description. Now authorization boundary, status, information types, and a title or description somebody
changed stay; what nobody edited follows the asset. *(engineering)* A description counts as untouched while it is still the text of the
asset, a name while title and system name are the same. Information types are only added. The question before a re-run names SSPs that
get another baseline, for example when a NIST-style run meets a BSI SSP. "Recreate" is unchanged. TEST-BOOTSTRAP-08/09.

### 4. Every generated SSP imports its baseline
`import-profile.href` → `#<resource>`, a back-matter resource whose document-id is the profile uuid
(same convention as the SSP editor's picker, ADR-0032 §7), so the SSP resolves in TALOS and passes
the import-profile rule. #8 (portable references) will add `rlinks` to such resources.

### 5. Empty control sets are skipped (PO Q5 2026-12-13)
OSCAL does not allow a profile that selects nothing. An asset whose category (with ancestors) has no
control in the catalog gets neither profile nor SSP, only a warning naming the asset and category;
likewise the ISMS SSP when no control is untagged. Against the full Grundschutz++ catalog
(@ 685defc) every asset of the shipped example still gets an SSP; the trimmed test excerpt
(TEST-BOOTSTRAP-04) skips 53 of 97 assets.

### 6. Single System is unchanged for now (PO Q6 2026-12-13) — *superseded by ADR-0054 §6*
It still leaves `import-profile` as it is; it does share the re-run question and merge (§3). A
backlog item tracks giving it a baseline too.

### 7. Generated text has no decision ids (ADR-0052) *(engineering, Boy Scout)*
Generated control-implementation descriptions no longer end in "ADR-0026".

### 8. Observability *(engineering)*
One structured `info` record per run, "Bootstrap plans applied", `decisionIds`
`[ADR-0053, ADR-0026]`, context `{mode, created, updated, profilesCreated, profilesUpdated,
keptControls, durationMs}`. Cost is linear in assets + controls; the per-category control filter is
computed once per category, not per asset.

## Consequences

**Positive:** generated SSPs name a resolvable baseline and pass the import-profile rule; tailoring a
BSI category profile once applies to every asset of that category; re-running is safe by default and
destructive only after an explicit choice.

**Negative:** BSI-style now writes profiles too (one per category in use) — more entries on the
Profiles page. If the user changes the catalog between runs, generated profiles are re-pointed and
earlier back-matter resources stay (harmless, unreferenced). An SSP whose baseline changes keeps the
earlier profile's back-matter resource in "update" mode (unreferenced). Generator warnings are still
English (localization sweep backlog item).

## Tests

TEST-BOOTSTRAP-06 (merge, pure), TEST-BOOTSTRAP-07 (baseline generation, pure), TEST-BOOTSTRAP-08
(apply: profiles, import-profile, update/recreate, log), TEST-BOOTSTRAP-09 (page: profile picker,
re-run dialog), TEST-BOOTSTRAP-10 (E2E: BSI baseline profiles, update keeps a hand-entered remark),
TEST-SCHEMA-08 G8 (NIST profile gate). Mutation check (2026-12-13): inverting the orphan rule, the
reuse-by-control-id branch, the update/recreate switch, or ignoring remarks each fails 3–9 tests.

## References
ADR-0026 (bootstrap), ADR-0032 (profiles, back-matter references, `resolveProfileControlIds`),
ADR-0033 (default creator), ADR-0040 (compliance gate, import-profile rule), ADR-0043 (identity),
ADR-0044 (TALOS props), ADR-0052 (no internal references in UI). Implementation:
`src/features/bootstrap/{generateBsi,generateNist,applyPlans,mergeControlImplementation,
bootstrapProvenance,planBuilders,BootstrapAssistantPage}.ts(x)`.
