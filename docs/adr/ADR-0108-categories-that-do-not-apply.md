# ADR-0108: Categories That Do Not Apply, and Information as a Target Object

- **Status:** Approved
- **Date:** 2026-12-26
- **Deciders:** Product owner (plan of v0.63.0, Q1–Q6 "as recommended"; information after a check of BSI 300-1 and OSCAL), engineering (marked)
- **Amends:** ADR-0102 §3 (nothing was recorded), ADR-0053 §1 and §3 (one more SSP; what "recreate" keeps), ADR-0056 (information types), ADR-0044 (two properties)
- **Decision IDs:** ADR-0108 (references ADR-0026, ADR-0039, ADR-0072, ADR-0087, ADR-0096, ADR-0106)

## Context

After every BSI-style run TALOS named the same categories without an asset; nobody could say why one does not apply. In the example these were 15 categories with 146 controls. Two of
them, "Informationen" and "Daten", can not be missing, as the assets name 41 information types.

| | BSI-Standard 300-1 (v1.0, 2026-10-20) and Grundschutz++ | OSCAL 1.2.3 |
|---|---|---|
| Information is | an asset (3.1) and a target object category, with "Daten" within it (3.4.2, annex 1) | `information-types` of a system, at least one per SSP |
| Controls for it | 40: "Daten" 35, "Informationen" 3, shared with "Nutzende" 2 | none; no predefined component type is data, and a `by-component` names a component |
| Protection need | of the business process, from the information in it (2.6) | impact on three goals, per information type |
| "Not applicable" | the control can not work or its component does not exist; a reason for each control (4.1.1) | `not-applicable`, with remarks |

## Decision

1. **The decision is in the SSP of the ISMS (PO)**, so it is in the evidence, the export and the backup. *(engineering)* A TALOS property in `system-characteristics` per category
   (`category-not-applicable`: title, reason in `remarks`), and one with the day (`category-decided-on`). `group` ties them and holds the id of the category, as BSI renames categories.
2. **A reason is required, TALOS adds the day (PO).** No approval by the management: that is for an unmet SOLLTE (ADR-0103), here the object does not exist. The reason stands for each control of
   the category, and TALOS lists them. One reason for several categories; what is within a selected one is selected too and can be left out. The page of the SSP changes a reason and takes a decision back.
3. *(engineering)* A control for several categories is settled when all of them that have no asset are. **A decision does not count once the category has an asset**; TALOS says so and leaves it to the user to take it back.
4. **"Recreate" keeps decisions (PO)**: a person made them.
5. **One SSP for all information (PO)**, "Informationen und Daten", with the controls of both categories, a profile "— Daten" and the information types of all assets. BSI lets similar assets be one
   (3.2) and counts controls of the same category once (3.4). The information types stay in every SSP. So neither category can be declared as not applicable; without any information type TALOS asks for them.
   Only BSI-style runs. *(engineering)* BSI does not say how information is written in OSCAL: this is our reading.
6. **Data that needs its own treatment gets an asset** of the category "Daten" *(engineering)*: an SSP of its own over the same profile. Information types with its name, or that it lists, leave the shared SSP, unless
   somebody described them there.
7. **An information type has the same `uuid` in every SSP** *(engineering)*, made from its name, as OSCAL asks for one per subject. A run adds it where it is missing and does not bring back a type that was renamed.

Rejected: an SSP per information type (41 with 40 controls each); the controls in every SSP (most are rules for the whole organization); in the SSP of the ISMS (it holds what has no category).

## Consequences

**Positive:** a run asks only what is new; BSI's controls for data are in a system, and NIST's view of the system stays. The example has 13 open categories with 108 controls.
**Negative:** the shared SSP is no system in the sense of NIST, like those of rooms and people. Its protection need is the highest of all assets. Two organizations with "Personaldaten" get the same uuid for it, as with
groups (ADR-0087). Impact per information type comes with C2.

## Tests
TEST-CATDEC-01 (decisions, what is open), TEST-INFO-01 (shared SSP, uuids, runs), TEST-CATDEC-02 (pages), TEST-CATDEC-E2E-01, TEST-BOOTSTRAP-01.
Mutation check (2026-12-26): 14 mutations; one survived and got a test.
