# ADR-0055: Catalog Updates — Preview, and Controls That Are No Longer a Requirement

- **Status:** Approved
- **Date:** 2026-12-19
- **Deciders:** Product owner (2026-12-19, ticket #10a), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2, §3 rule and appearance), engineering (everything marked)
- **Amends:** ADR-0043 §3 (the version dialog shows a preview; controls removed upstream no longer show
  as merely unresolved), ADR-0034 and ADR-0035 (what the dashboard counts), ADR-0011 (symbol ⊘)
- **Decision IDs:** ADR-0055 (references ADR-0016, ADR-0021, ADR-0032, ADR-0039, ADR-0054)

## Context

BSI changed every control id in its catalogs from a readable form (`ASST.1.1`) to `_{uuid}` in
December 2026. The readable ids were positional: between BSI `685defc` and `6d4a2b8`, 36 of the 902
Kernel labels moved to a different control. The new ids are stable across versions. "Update the
loaded one" (ADR-0043) replaced a catalog without saying what changed, and SSP requirements whose
control was gone showed a raw id and "not found".

## Decision

### 1. Controls are matched by id only (PO)
References are never moved from one control id to another — not by label and not by
`alt-identifier`. There is no migration of content that uses the old readable ids: TALOS is in its
MVP phase and no live content exists. The `_{uuid}` lookup form of ADR-0021 still resolves.

### 2. Preview before an update (PO)
When a catalog or profile is already loaded in another version, the ADR-0043 dialog lists the
controls that are new, removed, withdrawn and changed (title, text, parameters), and the SSPs that
implement a removed or withdrawn control. Nothing is written before the user chooses.
*(engineering)* `src/models/controlDiff.ts` compares, `src/data/updateImpact.ts` supplies the
workspace context. A profile is compared by its effective controls; if its sources are not in the
workspace the dialog says that no preview is possible. A failed preview is logged and never blocks
the update.

### 3. Removed controls stay on the SSP (PO)
An implemented requirement whose control was removed stays on the SSP, marked "No longer a
requirement" and greyed out exactly like a withdrawn control. Its content stays editable.
*(engineering)* `requirementStateResolver` (`src/data/requirementState.ts`) decides, in this order:

| Situation | State |
|---|---|
| the baseline (import-profile) contains the control | `required`, or `withdrawn` if its OSCAL `status` prop says so |
| a document the baseline builds on dropped the control in an update | `removed`, with its last known content |
| another workspace catalog contains it (a control the user added beyond the baseline) | `required` / `withdrawn` |
| the baseline resolves completely and nothing contains the id | `removed` |
| otherwise (no baseline, or a source is missing) | `unknown`: shown as before; TALOS does not claim a removal it cannot know |

### 4. Last known content (engineering)
`_{uuid}` ids mean nothing to a reader, so an update in place keeps the dropped controls on the
updated record (`StoredArtifact.removedControls`; IndexedDB only, never exported, no `DB_VERSION`
bump). A control that returns in a later version leaves the list.

### 5. Dashboard (engineering, follows from §3)
Control Coverage does not count removed and withdrawn requirements; it states how many were left
out. Risk Coverage ignores withdrawn controls.

### 6. Module boundary (engineering)
The bundled library index moved from `libraryLoader.ts` to `libraryManifest.ts`, so the import path
can use reference resolution without a module cycle.

### 7. Observability (engineering)
The `Artifact identity decision` log record of an update carries the preview's counts and adds
`ADR-0055` to its `decision_ids`. No control ids or titles are logged.

## Amendment (2026-12-19): deselected controls and component-definitions
Decided by: product owner. Mechanics: engineering.

- **Deselecting counts as removing:** a control deselected in a profile inside TALOS shows as "no
  longer a requirement" on the SSPs that build on it. `saveProfile` (`src/data/saveProfile.ts`) records
  what a save drops from the effective controls, in the same `removedControls` list as an update (§4);
  the profile editor and the bootstrap assistant's regenerated baselines save through it. A control the
  user added beyond the baseline was never in it, so it stays a requirement. If a source of the profile
  is missing, nothing is recorded.
- **Component-definitions** show removed and withdrawn controls the same way, on the read page and in
  the editor, decided by the control-implementation's `source`. Their content stays editable.
- **Limit:** controls deselected before this version were not recorded and still show as requirements.

## Amendment (2026-12-22): withdrawn controls and new selections
Decided by: product owner (ticket #10d). Mechanics: engineering.

- **Not offered, not added:** control pickers, the include list of a profile, the target-object selection, the
  profile, component-definition and bootstrap assistants, and adding a profile's controls to an SSP leave
  withdrawn controls out and say how many.
- **Never dropped:** what already selects a withdrawn control keeps it. A checklist shows it until it is
  deselected; a bootstrap re-run ("update") keeps the SSP's requirement, even an empty one, and the generated
  profile's selection. "Recreate" starts afresh, without it.
- **"All controls" stays all:** a profile with `include-all` still contains withdrawn controls; only new
  requirements leave them out. The exclude list and profile groups still offer them.

## Consequences

**Positive:** users see what an update does first; work on a dropped control is neither lost nor
mistaken for an open requirement; references cannot silently point at a different control.
**Negative:** after the update to the `_{uuid}` catalogs, all old content shows as "no longer a
requirement" (accepted, §1). A mistyped control id in an SSP with a complete baseline gets the same
mark on the read page. Records grow by the controls they dropped.

## Tests
TEST-UPDATE-01 (comparison), -02 (import, preview, states), -03 (UI), -04 (E2E); -05 (deselection), -06 (component-definitions);
TEST-DASH-01 and TEST-DASH-02 extended; TEST-WITHDRAWN-01, -02 (new selections).
