# ADR-0073: Using Mapping Collections — Related Controls and Compliance with Other Standards

- **Status:** Approved — amended by ADR-0075 (mappings in the starchart), by ADR-0098 (a failed audit shows); amended by ADR-0115 (own tab)
- **Date:** 2026-12-22
- **Deciders:** Product owner (2026-12-22, ticket #15 Q1–Q5), engineering (marked)
- **Amends:** ADR-0071 §1 (later steps now use a mapping) and §2 (finding a control), ADR-0034 (a dashboard section)
- **Decision IDs:** ADR-0073 (references ADR-0021, ADR-0035, ADR-0037, ADR-0055, ADR-0071)

## Context

BSI's mappings go from another standard (source) to Grundschutz++ (target). In OSCAL "5.1 is a **subset of** X" means X
asks for everything 5.1 asks, and more. By that definition X covers 5.1, but BSI also maps narrow requirements (DNS) to
general ones (network rules), which proves little. Counting only "equal" and "equivalent", 16 of 93 ISO controls could
ever be covered; with "subset of", 89 (files of 2026-12-11).

## Decision

### 1. Which control is meant *(engineering)*
A mapped control is compared with a catalog's or SSP's control by its **`alt-identifier`**, or by its id if it has none;
never by label. An id that is not a UUID says nothing outside the named catalog: `KONF.2.2` is an old Kernel id and
today a different control in BSI's TLS catalog. For display, a UUID is also looked up in the other catalogs of the
workspace, before the label. So the mappings work with the Grundschutz++ catalog alone.

### 2. On the catalog page
Each control shows the controls of other standards mapped to it, with the relationship and a link to the mapping. It
works from either side of a mapping.

### 3. Coverage of a source control (PO)
The status of a **target** is the least complete one over the chosen SSPs that require it (all, one SSP, or one SSP
group with its subgroups); "not applicable" counts only if nothing else is there. `implemented` and `alternative` count
as implemented (as in ADR-0035). For each entry of the mapping, all its targets count together:

| Level | When |
|---|---|
| fully covered | all targets implemented, `equal-to` / `equivalent-to` |
| covered by a broader requirement – please check | all targets implemented, `subset-of`; never added to "fully" |
| partially covered | all implemented with another relationship, or some target (partly) implemented |
| open | a target is in an SSP, none is implemented |
| in no SSP | no target is in an SSP |
| not applicable | every target is |
| no counterpart | the mapping relates it to nothing (also for a mapping BSI has not finished) |

A target that is not applicable drops out of its entry. A target that was withdrawn, or is missing in the catalog the
mapping names, is not implemented and marked. A control with several entries gets its best level *(engineering)*: each
entry says by itself what covers it. Percentages are of the controls that have a counterpart, and say so *(engineering)*.

### 4. Where
A **Coverage** tab on the mapping page (totals, filter, targets and SSPs behind each result) and one line per mapping on
the dashboard.

## Consequences

**Positive:** Grundschutz++ work shows what it does for ISO 27001, without calling something covered that is not proven.
**Negative:** coverage is calculated for a mapping's *source* only: a mapping from Grundschutz++ to another standard shows
related controls but no useful coverage. Several partial entries that together cover a control stay "partially".
A mapped *statement* is never counted as implemented.

## Tests
TEST-MAPUSE-01 (related controls), TEST-MAPUSE-02 (catalog page), TEST-MAPUSE-03 (coverage rules), TEST-MAPUSE-04 (tab and
dashboard), TEST-MAPUSE-05 (E2E).
